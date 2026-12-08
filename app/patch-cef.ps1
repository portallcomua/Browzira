param(
  [Parameter(Mandatory=$true)][string]$CefRoot,
  [string]$Version = '1.2.0'
)

$ErrorActionPreference = 'Stop'

$cmakeFile = Join-Path $CefRoot 'tests/cefsimple/CMakeLists.txt'
$appFile   = Join-Path $CefRoot 'tests/cefsimple/simple_app.cc'
$mainFile  = Join-Path $CefRoot 'tests/cefsimple/cefsimple_win.cc'

if (!(Test-Path $cmakeFile) -or !(Test-Path $appFile) -or !(Test-Path $mainFile)) {
  throw 'CEF standard distribution does not contain expected tests/cefsimple sources.'
}

# 1. Rename target from cefsimple to BrowziraCEF so compiled executable is BrowziraCEF.exe.
$cmake = Get-Content -LiteralPath $cmakeFile -Raw
if ($cmake -match 'set\(CEF_TARGET "cefsimple"\)') {
  $cmake = $cmake.Replace('set(CEF_TARGET "cefsimple")', 'set(CEF_TARGET "BrowziraCEF")')
  Set-Content -LiteralPath $cmakeFile -Value $cmake -Encoding utf8
}
if ($cmake -notmatch 'set\(CEF_TARGET "BrowziraCEF"\)') {
  throw 'Could not rename CEF_TARGET to BrowziraCEF in tests/cefsimple/CMakeLists.txt.'
}


# 1a. CMake/MSBuild derives the manifest filename from CEF_TARGET.
# Keep the upstream cefsimple manifest available under the renamed target.
$manifestDir = Join-Path $CefRoot 'tests/cefsimple/win'
$sourceManifest = Join-Path $manifestDir 'cefsimple.exe.manifest'
$targetManifest = Join-Path $manifestDir 'BrowziraCEF.exe.manifest'
if (!(Test-Path $sourceManifest)) {
  $sourceManifest = Get-ChildItem -LiteralPath $manifestDir -Filter 'cefsimple*.manifest' -File |
    Where-Object { $_.Name -ne 'compatibility.manifest' } |
    Select-Object -First 1 -ExpandProperty FullName
}
if (!$sourceManifest -or !(Test-Path $sourceManifest)) {
  throw "Original CEF application manifest was not found in $manifestDir."
}
Copy-Item -LiteralPath $sourceManifest -Destination $targetManifest -Force
Write-Host "Copied CEF application manifest to $targetManifest."

# 2. Patch simple_app.cc: Chrome runtime UI (full tabs, omnibox, Google Sign-In, DevTools) + start URL.
$app = Get-Content -LiteralPath $appFile -Raw
if ($app -notmatch 'GetBrowziraStartUrl') {
  $app = $app.Replace('#include <string>', "#include <algorithm>`r`n#include <string>`r`n#include <windows.h>")
  $helper = @'
namespace {

CefString GetBrowziraStartUrl() {
  wchar_t executable[MAX_PATH + 1] = {};
  const DWORD length = GetModuleFileNameW(nullptr, executable, MAX_PATH);
  if (length == 0 || length >= MAX_PATH) {
    return CefString("https://www.google.com");
  }
  std::wstring directory(executable, length);
  const size_t slash = directory.find_last_of(L"\\/");
  if (slash == std::wstring::npos) {
    return CefString("https://www.google.com");
  }
  directory.resize(slash + 1);
  directory += L"start\\index.html";
  std::replace(directory.begin(), directory.end(), L'\\', L'/');
  return CefString(std::wstring(L"file:///") + directory);
}
'@
  $app = $app.Replace('namespace {', $helper)
  $app = $app.Replace('  std::string url;', '  CefString url;')
  $app = $app.Replace('    url = "https://www.google.com";', '    url = GetBrowziraStartUrl();')
  if ($app -notmatch 'url = GetBrowziraStartUrl') {
    throw 'Could not patch CEF default startup URL in simple_app.cc.'
  }
}

$defaultStyle = 'cef_runtime_style_t runtime_style = CEF_RUNTIME_STYLE_DEFAULT;'
if ($app.Contains($defaultStyle)) {
  $app = $app.Replace($defaultStyle, 'cef_runtime_style_t runtime_style = CEF_RUNTIME_STYLE_CHROME;')
}
if ($app -notmatch 'runtime_style = CEF_RUNTIME_STYLE_CHROME') {
  throw 'Could not enable CEF_RUNTIME_STYLE_CHROME in simple_app.cc.'
}
Set-Content -LiteralPath $appFile -Value $app -Encoding utf8

# 3. Patch cefsimple_win.cc: portable Profile, OS locale fallback, Chrome UA product for Google Sign-In.
$main = Get-Content -LiteralPath $mainFile -Raw
if ($main -notmatch 'Browzira portable profile') {
  $main = $main.Replace('#include <windows.h>', "#include <windows.h>`r`n#include <algorithm>`r`n#include <cwctype>`r`n#include <string>")
  $needle = '  CefSettings settings;'
  $replacement = @"
  CefSettings settings;
  // Browzira portable profile: all browser data stays beside BrowziraCEF.exe.
  wchar_t executable[MAX_PATH + 1] = {};
  const DWORD executable_length = GetModuleFileNameW(nullptr, executable, MAX_PATH);
  if (executable_length == 0 || executable_length >= MAX_PATH) {
    return 2;
  }
  std::wstring app_directory(executable, executable_length);
  const size_t app_slash = app_directory.find_last_of(L"\\/");
  if (app_slash == std::wstring::npos) {
    return 2;
  }
  app_directory.resize(app_slash + 1);
  const std::wstring profile_directory = app_directory + L"Profile";
  CreateDirectoryW(profile_directory.c_str(), nullptr);
  CefString(&settings.root_cache_path) = profile_directory;
  CefString(&settings.cache_path) = profile_directory;
  settings.persist_session_cookies = true;
  CefString(&settings.log_file) = app_directory + L"Browzira.log";
  settings.log_severity = LOGSEVERITY_INFO;
  CefString(&settings.user_agent_product) = "Chrome/158.0.0.0 Browzira/$Version";

  // Auto-detect Windows locale and enforce non-Russian fallback to Ukrainian (uk).
  std::wstring detected_lang = L"uk";
  std::wstring accept_langs = L"uk,en";
  if (command_line->HasSwitch("lang")) {
    detected_lang = command_line->GetSwitchValue("lang").ToWString();
  } else {
    wchar_t locale_buf[LOCALE_NAME_MAX_LENGTH] = {};
    if (GetUserDefaultLocaleName(locale_buf, LOCALE_NAME_MAX_LENGTH) > 0) {
      std::wstring lower_loc(locale_buf);
      std::transform(lower_loc.begin(), lower_loc.end(), lower_loc.begin(),
                     [](wchar_t c) { return static_cast<wchar_t>(std::towlower(c)); });
      if (lower_loc == L"ru" || lower_loc.rfind(L"ru-", 0) == 0) {
        detected_lang = L"uk";
      } else {
        size_t dash = lower_loc.find(L'-');
        detected_lang = (dash == std::wstring::npos) ? lower_loc : lower_loc.substr(0, dash);
      }
    }
  }
  if (command_line->HasSwitch("accept-lang")) {
    accept_langs = command_line->GetSwitchValue("accept-lang").ToWString();
  } else if (detected_lang != L"uk") {
    accept_langs = detected_lang + L",uk,en";
  }
  CefString(&settings.locale) = detected_lang;
  CefString(&settings.accept_language_list) = accept_langs;
  if (command_line->HasSwitch("no-sandbox")) {
    settings.no_sandbox = true;
  }
"@
  if (!$main.Contains($needle)) { throw 'Could not locate CefSettings initialization in cefsimple_win.cc.' }
  $main = $main.Replace($needle, $replacement)
  Set-Content -LiteralPath $mainFile -Value $main -Encoding utf8
}

Write-Host "Browzira CEF 158 patches applied successfully (version $Version)."
