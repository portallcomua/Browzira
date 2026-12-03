#include <windows.h>
#include <shlwapi.h>
#include <string>
#include <vector>
#pragma comment(lib, "Shlwapi.lib")
static std::wstring Quote(const std::wstring& value) {
  std::wstring out = L"\"";
  for (wchar_t c : value) { if (c == L'"') out += L'\\'; out += c; }
  return out + L"\"";
}
int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
  wchar_t module[MAX_PATH] = {};
  DWORD n = GetModuleFileNameW(nullptr, module, MAX_PATH);
  if (!n || n >= MAX_PATH) return 10;
  std::wstring dir(module, n);
  size_t slash = dir.find_last_of(L"\\/");
  if (slash == std::wstring::npos) return 11;
  dir.resize(slash + 1);
  std::wstring browser = dir + L"BrowziraCEF.exe";
  std::wstring page = dir + L"start\\index.html";
  std::wstring profile = dir + L"Profile";
  if (GetFileAttributesW(browser.c_str()) == INVALID_FILE_ATTRIBUTES) return 12;
  if (GetFileAttributesW(page.c_str()) == INVALID_FILE_ATTRIBUTES) return 13;
  CreateDirectoryW(profile.c_str(), nullptr);
  wchar_t url[MAX_PATH * 4] = {};
  DWORD url_size = static_cast<DWORD>(MAX_PATH * 4);
  if (UrlCreateFromPathW(page.c_str(), url, &url_size, 0) != S_OK) return 14;
  std::wstring command = Quote(browser) + L" --url=" + Quote(url) +
      L" --user-data-dir=" + Quote(profile) +
      L" --persist-session-cookies --disable-gpu --do-not-de-elevate --lang=uk --accept-lang=uk,en" +
      L" --log-file=" + Quote(dir + L"Browzira.log") + L" --log-severity=info";
  STARTUPINFOW si = {}; si.cb = sizeof(si);
  PROCESS_INFORMATION pi = {};
  std::vector<wchar_t> mutable_command(command.begin(), command.end());
  mutable_command.push_back(L'\0');
  if (!CreateProcessW(browser.c_str(), mutable_command.data(), nullptr, nullptr,
                      FALSE, 0, nullptr, dir.c_str(), &si, &pi))
    return static_cast<int>(GetLastError());
  CloseHandle(pi.hThread);
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD exit_code = 1; GetExitCodeProcess(pi.hProcess, &exit_code);
  CloseHandle(pi.hProcess);
  return static_cast<int>(exit_code);
}