# Browzira

Власний портативний браузер для Windows (x64) на базі Chromium Embedded Framework (CEF 158) з повноцінним Chrome Runtime, інтеграцією UA Project Manager та режимом розробника UAServer.

## Реалізовані можливості

- **Повноцінний вхід у Google**: використовується `CEF_RUNTIME_STYLE_CHROME`, коректний `user_agent_product` та постійний профіль у теці `Profile/` з `persist_session_cookies`.
- **Автоматичне визначення мови Windows**: `Browzira.exe` визначає системну мову через `GetUserDefaultLocaleName` / `GetUserDefaultUILanguage` і передає `--lang` та `--accept-lang` у `BrowziraCEF.exe`.
- **Повідомлення про непідтримувану російську мову**: при виявленні `ru`/`ru-*` браузер показує попередження та автоматично перемикається на українську (`uk`).
- **Інтеграція реклами UA Project Manager**: завантаження Header/Footer і рекламного блоку з `uaserver.pp.ua/wp-json/uapm/v1/` з обліком показів (`ad_impression`) і кліків (`ad_click`).
- **Автоматичне оновлення Browzira**: перевірка нових релізів GitHub (`releases/latest`) через WinHTTP та безпечне оновлення скриптом `updater.ps1` зі збереженням теки `Profile/`.
- **Збірка готового `.exe` і `.zip` прямо на GitHub**: workflow `.github/workflows/build-windows.yml` використовує `7z.exe` (усуває 120-хвилинне зависання `tar.exe -xjf` на `windows-2022`), компілює `BrowziraCEF.exe` (з `-DUSE_SANDBOX=OFF` без конфлікту `bootstrap.exe`) та `Browzira.exe`, виконує перевірку запуску на Windows і публікує `Browzira-Windows-x64-Portable.zip` у GitHub Artifacts та GitHub Releases.
- **Режим розробника разом з UAServer**: швидкі посилання (`localhost`, `phpMyAdmin`, `wp-admin`, `wp-json`), перевірка доступності локального сервера, пошук у теці `www` і WordPress REST API.
