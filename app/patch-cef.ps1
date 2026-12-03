param(
  [Parameter(Mandatory=$true)][string]$CefRoot
)
$ErrorActionPreference = 'Stop'

$appFile = Join-Path $CefRoot 'tests/cefsimple/simple_app.cc'
$mainFile = Join-Path $CefRoot 'tests/cefsimple/cefsimple_win.cc'

if (!(Test-Path $appFile) -or !(Test-Path $mainFile)) {
  throw 'CEF standard distribution does not contain expected cefsimple sources.'
}

$app = Get-Content -LiteralPath $appFile -Raw
if ($app -notmatch 'GetBrowziraStartUrl') {
  $app = $app.Replace('#include <string>', "#include <algorithm>`r`n#include <string>`r`n#include <windows.h>")
  $marker = 'namespace {'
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
  $app = $app.Replace($marker, $helper)
  $app = $app.Replace('  std::string url;', '  CefString url;')
  $app = $app.Replace('    url = "https://www.google.com";', '    url = GetBrowziraStartUrl();')
  if ($app -notmatch 'url = GetBrowziraStartUrl') {
    throw 'Could not patch CEF default startup URL.'
  }
  Set-Content -LiteralPath $appFile -Value $app -Encoding utf8
}

$main = Get-Content -LiteralPath $mainFile -Raw
if ($main -notmatch 'Browzira portable profile') {
  $main = $main.Replace('#include <windows.h>', "#include <windows.h>`r`n#include <string>")
  $needle = '  CefSettings settings;'
  $replacement = @'
  CefSettings settings;
  settings.chrome_runtime = true;

  // Browzira portable profile: all browser data stays beside Browzira.exe.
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
  const std::wstring cache_directory = profile_directory + L"\\Default";
  CreateDirectoryW(profile_directory.c_str(), nullptr);
  CreateDirectoryW(cache_directory.c_str(), nullptr);
  CefString(&settings.root_cache_path) = profile_directory;
  CefString(&settings.cache_path) = cache_directory;
  settings.persist_session_cookies = true;
  CefString(&settings.log_file) = app_directory + L"Browzira.log";
  settings.log_severity = LOGSEVERITY_INFO;
'@
  if (!$main.Contains($needle)) { throw 'Could not locate CefSettings initialization.' }
  $main = $main.Replace($needle, $replacement)
  Set-Content -LiteralPath $mainFile -Value $main -Encoding utf8
}


# Use the full Chrome runtime UI (tabs, omnibox, bookmarks and downloads).
$simpleAppFile = Join-Path $CefRoot 'tests/cefsimple/simple_app.cc'
$simpleApp = Get-Content -LiteralPath $simpleAppFile -Raw
$defaultStyle = 'cef_runtime_style_t runtime_style = CEF_RUNTIME_STYLE_DEFAULT;'
if ($simpleApp.Contains($defaultStyle)) {
  $simpleApp = $simpleApp.Replace($defaultStyle, 'cef_runtime_style_t runtime_style = CEF_RUNTIME_STYLE_CHROME;')
  Set-Content -LiteralPath $simpleAppFile -Value $simpleApp -Encoding utf8
}
if ($simpleApp -notmatch 'runtime_style = CEF_RUNTIME_STYLE_CHROME') {
  throw 'Could not enable the full Chrome browser UI.'
}

# Prefer software rendering for compatibility with older graphics adapters.
$main = Get-Content -LiteralPath $mainFile -Raw
$commandLineInit = 'command_line->InitFromString(::GetCommandLineW());'
if ($main.Contains($commandLineInit) -and $main -notmatch 'AppendSwitch\("disable-gpu"\)') {
  $main = $main.Replace($commandLineInit, $commandLineInit + "`r`n  command_line->AppendSwitch(`"disable-gpu`");")
  Set-Content -LiteralPath $mainFile -Value $main -Encoding utf8
}

Write-Host 'Browzira CEF source patches applied.'
