# astrozet-mcp

Локальный MCP-сервер вокруг установленного астропроцессора **`C:\ZET 9`** — без внешних зависимостей, без интернета и без API-ключей.

## Как устроен

- **`bin\zet-sweph-bridge.exe`** — маленький 32-битный мост (собран встроенным в Windows компилятором `csc.exe /platform:x86`), который напрямую загружает родную **`C:\ZET 9\swedll32.dll`** (`1.79.00`) и файлы эфемерид **`C:\ZET 9\Swiss\`**.
- **`src\server.mjs`** — MCP-сервер (Node.js ESM, `stdio` JSON-RPC 2.0, 25 инструментов).
- **`src\zet-atlas.mjs`** — парсер реверс-инжиниренного бинарного атласа **`C:\ZET 9\ATLAS\City{c,e,r}.dat`** (14 164 города с русскими/английскими названиями и координатами).
- **`src\zet-zones.mjs`** — декодер реверс-инжиниренной базы исторических часовых поясов **`C:\ZET 9\Zones\{index,zones,tables}.dat`** (2 809 зон, 311 558 32-байтных записей; для дат новее последнего перехода в таблице ZET 9 автоматически сверяет с IANA, например РФ после 2014 г.).
- **`src\zet-dbase.mjs`** — чтение и запись баз карт **`C:\ZET 9\DBase\*.zbs`** + открытие карты прямо в окне программы через `Charts\chart.dat` и `zet.exe /RunD`.
- **`src\zet-aspects.mjs`** — парсер углов, орбисов и весов из **`C:\ZET 9\ASPECTS\*.a2`** + поиск конфигураций (Стеллиум, Тау-квадрат, Большой тригон, Большой крест, Йод).
- **`src\zet-dignities.mjs`** — таблицы терм, триплицитетов и деканов из корня `C:\ZET 9` (`*.ter`, `*.trr`, `*.dec`) + взаимные рецепции и акцидентальная сила.
- **`src\zet-parts.mjs`** — формулы жребиев из **`C:\ZET 9\Parses\*.prs`**.
- **`src\zet-texts.mjs`** — индексация и поиск по **41** русской книге толкований в **`C:\ZET 9\LANGUAGE\Russian\Txt\`** (Сакоян, Глоба, Шулман, бизнес-транзиты, лунные дни, звёзды и др.).

## Команды

```powershell
# Пересобрать 32-битный мост (нужен только встроенный .NET Framework csc.exe)
npm run build:bridge

# Запустить автопроверку (сверка с C:\ZET 9\Wrk\aspects.txt и transit.txt)
npm test

# Запустить MCP-сервер вручную
npm start
```

## Подключение в Antigravity (`~/.gemini/config/mcp_config.json`)

```json
{
  "mcpServers": {
    "astrozet": {
      "command": "node",
      "args": ["<path-to>\\astrozet-mcp\\src\\server.mjs"],
      "env": {
        "ZET9_DIR": "C:\\ZET 9"
      }
    }
  }
}
```

После добавления перезапусти/переподключи MCP-серверы в панели Antigravity.

## Доступные инструменты (25)

- **ZET 9 / базы / атлас / пояса:** `zet_status`, `list_databases`, `list_charts`, `get_chart`, `save_chart`, `open_in_zet`, `search_city`, `lookup_timezone`
- **Натальная карта и классика:** `calculate_natal`, `calculate_dignities`, `calculate_parts`, `calculate_fixed_stars`
- **Прогнозы:** `calculate_transits`, `calculate_return` (соляр/лунар/планеты), `calculate_progressions`, `calculate_directions` (solar arc / символические), `calculate_forecast`
- **Совместимость:** `calculate_synastry`, `calculate_composite` (midpoint / Дэвисона)
- **Небо и выбор времени:** `get_current_sky`, `calculate_eclipses`, `find_election_windows`
- **Библиотеки толкований:** `list_texts`, `lookup_interpretation`, `search_interpretations`

## Проверка точности

- Эталон **`C:\ZET 9\Wrk\aspects.txt`** (`7.09.2006 12:56:07 GMT`, `0n00 0e00`): совпадение углов с точностью до **0–1 угловой секунды**.
- Транзиты проверяются по точному углу в момент `exact` напрямую через `swedll32.dll` (допустимая погрешность `< 0.002°`), а также сверяются локально с эталонами из `C:\ZET 9\Wrk\`.

## Особенность таблицы поясов ZET 9

База `C:\ZET 9\Zones\tables.dat` полностью расшифрована (7-байтный аддитивный ключ `[0x01, 0x06, 0x09, 0x11, 0x09, 0x0d, 0x04]` со сбросом фазы `3` в начале каждой зоны). Для некоторых стран (например, РФ `06USSR06` / `76USSR76`) таблица в ZET 9.2.0.i заканчивается переходом `27.03.2011` (`+04:00` для МСК). Сервер честно отслеживает дату последнего перехода: до неё берёт значение напрямую из `Zones\tables.dat`, а для более поздних дат автоматически использует актуальный IANA (`+03:00` для МСК) и при расхождении добавляет пояснение `tzWarning`.
