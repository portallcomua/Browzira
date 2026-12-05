#include <windows.h>
#include <shlwapi.h>
#include <shellapi.h>
#include <winhttp.h>
#include <algorithm>
#include <cwctype>
#include <fstream>
#include <memory>
#include <sstream>
#include <string>
#include <vector>
#include "version_info.h"

#pragma comment(lib, "Shlwapi.lib")
#pragma comment(lib, "Winhttp.lib")
#pragma comment(lib, "Shell32.lib")
#pragma comment(lib, "User32.lib")
#pragma comment(lib, "Advapi32.lib")

#ifndef BROWZIRA_DEFAULT_VERSION
#define BROWZIRA_DEFAULT_VERSION L"1.2.0"
#endif

static std::wstring Quote(const std::wstring& value) {
  std::wstring out = L"\"";
  for (wchar_t c : value) {
    if (c == L'"') out += L'\\';
    out += c;
  }
  return out + L"\"";
}

static std::wstring ToLower(std::wstring s) {
  std::transform(s.begin(), s.end(), s.begin(), [](wchar_t c) {
    return static_cast<wchar_t>(std::towlower(c));
  });
  return s;
}

static std::wstring Trim(std::wstring s) {
  while (!s.empty() && (s.back() == L'\r' || s.back() == L'\n' || s.back() == L' ' || s.back() == L'\t')) {
    s.pop_back();
  }
  size_t i = 0;
  while (i < s.size() && (s[i] == L' ' || s[i] == L'\t')) i++;
  return s.substr(i);
}

static std::wstring ReadLocalVersion(const std::wstring& dir) {
  std::wifstream f(dir + L"version.txt");
  if (!f.is_open()) return BROWZIRA_DEFAULT_VERSION;
  std::wstring line;
  std::getline(f, line);
  line = Trim(line);
  return line.empty() ? BROWZIRA_DEFAULT_VERSION : line;
}

struct LocaleDecision {
  std::wstring osLocale;       // e.g. uk-UA, en-US, ru-RU
  std::wstring cefLang;        // e.g. uk, en, pl
  std::wstring acceptLangs;    // e.g. uk,en
  bool isRussianUnsupported = false;
};

static LocaleDecision DetectWindowsLocale() {
  LocaleDecision dec;
  wchar_t localeBuf[LOCALE_NAME_MAX_LENGTH] = {};
  if (GetUserDefaultLocaleName(localeBuf, LOCALE_NAME_MAX_LENGTH) > 0) {
    dec.osLocale = localeBuf;
  } else {
    LANGID langId = GetUserDefaultUILanguage();
    if (PRIMARYLANGID(langId) == LANG_UKRAINIAN) dec.osLocale = L"uk-UA";
    else if (PRIMARYLANGID(langId) == LANG_RUSSIAN) dec.osLocale = L"ru-RU";
    else dec.osLocale = L"en-US";
  }

  std::wstring lower = ToLower(dec.osLocale);
  LANGID uiLang = GetUserDefaultUILanguage();
  if (lower == L"ru" || lower.rfind(L"ru-", 0) == 0 || PRIMARYLANGID(uiLang) == LANG_RUSSIAN) {
    dec.isRussianUnsupported = true;
    dec.cefLang = L"uk";
    dec.acceptLangs = L"uk,en";
    return dec;
  }

  size_t dash = lower.find(L'-');
  std::wstring primary = (dash == std::wstring::npos) ? lower : lower.substr(0, dash);
  if (primary.empty()) primary = L"uk";

  dec.cefLang = primary;
  if (primary == L"uk") {
    dec.acceptLangs = L"uk,en";
  } else if (primary == L"en") {
    dec.acceptLangs = L"en-US,en,uk";
  } else {
    dec.acceptLangs = primary + L",uk,en";
  }
  return dec;
}

static bool HasArg(const std::wstring& cmdLine, const std::wstring& needle) {
  return ToLower(cmdLine).find(ToLower(needle)) != std::wstring::npos;
}

static std::string HttpGetUtf8(const wchar_t* host, const wchar_t* path) {
  std::string result;
  HINTERNET hSession = WinHttpOpen(L"BrowziraUpdater/1.2",
                                   WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                                   WINHTTP_NO_PROXY_NAME,
                                   WINHTTP_NO_PROXY_BYPASS, 0);
  if (!hSession) return result;
  WinHttpSetTimeouts(hSession, 4000, 4000, 4000, 5000);

  HINTERNET hConnect = WinHttpConnect(hSession, host, INTERNET_DEFAULT_HTTPS_PORT, 0);
  if (hConnect) {
    HINTERNET hRequest = WinHttpOpenRequest(hConnect, L"GET", path, nullptr,
                                            WINHTTP_NO_REFERER,
                                            WINHTTP_DEFAULT_ACCEPT_TYPES,
                                            WINHTTP_FLAG_SECURE);
    if (hRequest) {
      const wchar_t* headers = L"Accept: application/vnd.github+json\r\nUser-Agent: Browzira-Windows\r\n";
      if (WinHttpSendRequest(hRequest, headers, static_cast<DWORD>(-1L),
                             WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
          WinHttpReceiveResponse(hRequest, nullptr)) {
        DWORD statusCode = 0;
        DWORD statusSize = sizeof(statusCode);
        WinHttpQueryHeaders(hRequest,
                            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                            WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusSize,
                            WINHTTP_NO_HEADER_INDEX);
        if (statusCode == 200) {
          DWORD avail = 0;
          while (WinHttpQueryDataAvailable(hRequest, &avail) && avail > 0) {
            std::vector<char> buf(avail);
            DWORD read = 0;
            if (WinHttpReadData(hRequest, buf.data(), avail, &read) && read > 0) {
              result.append(buf.data(), read);
              if (result.size() > 262144) break;
            } else {
              break;
            }
          }
        }
      }
      WinHttpCloseHandle(hRequest);
    }
    WinHttpCloseHandle(hConnect);
  }
  WinHttpCloseHandle(hSession);
  return result;
}

static std::string ExtractJsonStringField(const std::string& json, const std::string& key) {
  std::string needle = "\"" + key + "\":\"";
  size_t pos = json.find(needle);
  if (pos == std::string::npos) return "";
  pos += needle.size();
  size_t end = json.find('"', pos);
  if (end == std::string::npos) return "";
  return json.substr(pos, end - pos);
}

static std::vector<int> ParseVersionParts(const std::string& v) {
  std::vector<int> parts;
  std::string cleaned = v;
  if (!cleaned.empty() && (cleaned[0] == 'v' || cleaned[0] == 'V')) cleaned = cleaned.substr(1);
  std::stringstream ss(cleaned);
  std::string seg;
  while (std::getline(ss, seg, '.')) {
    try {
      parts.push_back(std::stoi(seg));
    } catch (...) {
      parts.push_back(0);
    }
  }
  while (parts.size() < 3) parts.push_back(0);
  return parts;
}

static bool IsRemoteVersionNewer(const std::string& localVer, const std::string& remoteVer) {
  if (remoteVer.empty() || remoteVer == "latest") return false;
  auto a = ParseVersionParts(localVer);
  auto b = ParseVersionParts(remoteVer);
  for (size_t i = 0; i < 3; ++i) {
    if (b[i] > a[i]) return true;
    if (b[i] < a[i]) return false;
  }
  return false;
}

static std::string WideToUtf8(const std::wstring& w) {
  if (w.empty()) return "";
  int len = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
  std::string out(len, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.c_str(), static_cast<int>(w.size()), out.data(), len, nullptr, nullptr);
  return out;
}

static DWORD WINAPI BackgroundUpdateCheckThread(LPVOID param) {
  std::unique_ptr<std::wstring> dirPtr(static_cast<std::wstring*>(param));
  const std::wstring& dir = *dirPtr;
  std::string localVer = WideToUtf8(ReadLocalVersion(dir));
  std::string body = HttpGetUtf8(L"api.github.com", L"/repos/portallcomua/Browzira/releases/latest");
  if (body.empty()) return 0;

  std::string tag = ExtractJsonStringField(body, "tag_name");
  std::string name = ExtractJsonStringField(body, "name");
  std::string zipUrl = ExtractJsonStringField(body, "browser_download_url");
  std::string candidate = tag;
  if (candidate == "latest" && name.find("Browzira ") == 0) {
    size_t sp = name.find(' ', 9);
    candidate = (sp == std::string::npos) ? name.substr(9) : name.substr(9, sp - 9);
  }

  std::ofstream out(dir + L"Profile\\update-status.json", std::ios::binary | std::ios::trunc);
  if (out.is_open()) {
    bool hasUpdate = IsRemoteVersionNewer(localVer, candidate);
    out << "{\"currentVersion\":\"" << localVer
        << "\",\"latestVersion\":\"" << candidate
        << "\",\"updateAvailable\":" << (hasUpdate ? "true" : "false")
        << ",\"downloadUrl\":\"" << zipUrl << "\"}";
  }
  return 0;
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR lpCmdLine, int) {
  std::wstring rawArgs = lpCmdLine ? lpCmdLine : L"";
  bool smokeTest = HasArg(rawArgs, L"--smoke-test");
  bool runUpdateNow = HasArg(rawArgs, L"--update");
  bool checkUpdateOnly = HasArg(rawArgs, L"--check-update");

  wchar_t module[MAX_PATH] = {};
  DWORD n = GetModuleFileNameW(nullptr, module, MAX_PATH);
  if (!n || n >= MAX_PATH) return 10;

  std::wstring dir(module, n);
  size_t slash = dir.find_last_of(L"\\/");
  if (slash == std::wstring::npos) return 11;
  dir.resize(slash + 1);

  if (runUpdateNow) {
    std::wstring updater = dir + L"updater.ps1";
    if (GetFileAttributesW(updater.c_str()) == INVALID_FILE_ATTRIBUTES) return 15;
    std::wstring psArgs = L"-NoProfile -ExecutionPolicy Bypass -File " + Quote(updater) +
                          L" -InstallDir " + Quote(dir) + L" -Relaunch";
    ShellExecuteW(nullptr, L"open", L"powershell.exe", psArgs.c_str(), dir.c_str(), SW_SHOWNORMAL);
    return 0;
  }

  std::wstring browser = dir + L"BrowziraCEF.exe";
  std::wstring page = dir + L"start\\index.html";
  std::wstring profile = dir + L"Profile";
  if (GetFileAttributesW(browser.c_str()) == INVALID_FILE_ATTRIBUTES) return 12;
  if (GetFileAttributesW(page.c_str()) == INVALID_FILE_ATTRIBUTES) return 13;
  CreateDirectoryW(profile.c_str(), nullptr);

  if (checkUpdateOnly) {
    auto* dirCopy = new std::wstring(dir);
    BackgroundUpdateCheckThread(dirCopy);
    return 0;
  }

  LocaleDecision loc = DetectWindowsLocale();
  std::wstring version = ReadLocalVersion(dir);

  // Requirement 24: Notify user if Russian Windows language is detected and switch to Ukrainian.
  if (loc.isRussianUnsupported && !smokeTest) {
    std::wstring marker = profile + L"\\.ru_lang_noticed";
    if (GetFileAttributesW(marker.c_str()) == INVALID_FILE_ATTRIBUTES) {
      MessageBoxW(
          nullptr,
          L"Російська мова інтерфейсу не підтримується в Browzira.\n"
          L"Мову браузера автоматично перемкнено на українську (uk).\n\n"
          L"Russian interface language is not supported in Browzira. "
          L"Switched automatically to Ukrainian (uk).",
          L"Browzira — Мова інтерфейсу",
          MB_OK | MB_ICONWARNING | MB_SETFOREGROUND);
      std::ofstream m(marker, std::ios::trunc);
      m << "1";
    }
  }

  // Launch non-blocking background update check via WinHTTP.
  if (!smokeTest) {
    HANDLE hUpdateThread = CreateThread(nullptr, 0, BackgroundUpdateCheckThread, new std::wstring(dir), 0, nullptr);
    if (hUpdateThread) CloseHandle(hUpdateThread);
  }

  wchar_t urlBuf[MAX_PATH * 4] = {};
  DWORD urlSize = static_cast<DWORD>(MAX_PATH * 4);
  if (UrlCreateFromPathW(page.c_str(), urlBuf, &urlSize, 0) != S_OK) return 14;

  std::wstring startUrl(urlBuf);
  startUrl += L"?oslang=" + loc.osLocale +
              L"&lang=" + loc.cefLang +
              L"&unsupported_ru=" + (loc.isRussianUnsupported ? L"1" : L"0") +
              L"&ver=" + version;

  std::wstring command = Quote(browser) +
                         L" --url=" + Quote(startUrl) +
                         L" --user-data-dir=" + Quote(profile) +
                         L" --root-cache-path=" + Quote(profile) +
                         L" --cache-path=" + Quote(profile) +
                         L" --persist-session-cookies" +
                         L" --do-not-de-elevate" +
                         L" --lang=" + loc.cefLang +
                         L" --accept-lang=" + loc.acceptLangs +
                         L" --log-file=" + Quote(dir + L"Browzira.log") +
                         L" --log-severity=info";

  if (smokeTest || HasArg(rawArgs, L"--software-gpu") || HasArg(rawArgs, L"--disable-gpu")) {
    command += L" --disable-gpu";
  }
  if (smokeTest) {
    command += L" --no-sandbox";
  }

  STARTUPINFOW si = {};
  si.cb = sizeof(si);
  PROCESS_INFORMATION pi = {};
  std::vector<wchar_t> mutableCommand(command.begin(), command.end());
  mutableCommand.push_back(L'\0');

  if (!CreateProcessW(browser.c_str(), mutableCommand.data(), nullptr, nullptr,
                      FALSE, 0, nullptr, dir.c_str(), &si, &pi)) {
    return static_cast<int>(GetLastError());
  }

  CloseHandle(pi.hThread);
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD exitCode = 1;
  GetExitCodeProcess(pi.hProcess, &exitCode);
  CloseHandle(pi.hProcess);
  return static_cast<int>(exitCode);
}
