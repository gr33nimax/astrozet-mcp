import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ZET9_DIR, BRIDGE_EXE, HOUSE_SYSTEMS } from './constants.mjs';
import { sweph } from './sweph-client.mjs';
import { listDatabases, listCharts, getChart, saveChart, openInZet } from './zet-dbase.mjs';
import { searchCity } from './zet-atlas.mjs';
import { getZonesStats, getZoneTable, resolveZetTimezone } from './zet-zones.mjs';
import { resolveTzOffsetForDate } from './constants.mjs';
import { listDignityTables } from './zet-dignities.mjs';
import { listPartSets } from './zet-parts.mjs';
import { listTexts, lookupInterpretation, searchInterpretations } from './zet-texts.mjs';
import {
  resolveChartInput, calculateNatal, calculateDignities, calculatePartsForChart,
  calculateFixedStarsForChart, calculateTransits, calculateReturn, calculateProgressions,
  calculateDirections, calculateSynastry, calculateComposite, getCurrentSky,
  calculateEclipses, findElectionWindows, calculateForecast,
} from './astro-engine.mjs';

const SERVER_INFO = {
  name: 'astrozet-mcp',
  version: '1.0.0',
};

const CHART_INPUT_SCHEMA = {
  type: 'object',
  description: 'Карта: либо chartName (из DBase\\*.zbs), либо date + time + city/lat+lon + tz',
  properties: {
    chartName: { type: 'string', description: 'Имя (или часть имени) карты из базы C:\\ZET 9\\DBase' },
    database: { type: 'string', description: 'Имя файла базы .zbs (по умолчанию поиск по всем)' },
    name: { type: 'string', description: 'Подпись карты' },
    date: { type: 'string', description: 'Дата (YYYY-MM-DD или DD.MM.YYYY)' },
    time: { type: 'string', description: 'Местное время (HH:MM или HH:MM:SS)' },
    tz: { type: 'string', description: 'Часовой пояс (+3, +4, -5 или IANA Europe/Moscow)' },
    city: { type: 'string', description: 'Название города (поиск в C:\\ZET 9\\ATLAS)' },
    lat: { type: ['number', 'string'], description: 'Широта (число или формат ZET, например 55n45)' },
    lon: { type: ['number', 'string'], description: 'Долгота (число или формат ZET, например 37e35)' },
    gender: { type: 'string', description: 'M/Ж' },
    comment: { type: 'string', description: 'Комментарий' },
  },
};

const TOOLS = [
  {
    name: 'zet_status',
    description: 'Проверить подключение к C:\\ZET 9: версия swedll32.dll, эфемериды Swiss, базы DBase, атлас, тексты, таблицы достоинств и жребиев.',
    inputSchema: { type: 'object', properties: {} },
    handler: async () => {
      const sweVer = await sweph.version();
      const dbs = listDatabases();
      const texts = listTexts();
      const dignities = listDignityTables();
      const partSets = listPartSets();
      const atlasSample = searchCity('Москва', 1);
      return {
        zetDir: ZET9_DIR,
        bridgeExe: BRIDGE_EXE,
        swedll32Version: sweVer,
        swissFiles: fs.existsSync(path.join(ZET9_DIR, 'Swiss')) ? fs.readdirSync(path.join(ZET9_DIR, 'Swiss')) : [],
        aspectSets: fs.existsSync(path.join(ZET9_DIR, 'ASPECTS')) ? fs.readdirSync(path.join(ZET9_DIR, 'ASPECTS')) : [],
        databases: dbs.map((d) => ({ name: d.name, chartCount: d.chartCount })),
        atlasCityCount: atlasSample.totalCities,
        zones: getZonesStats(),
        textLibraryCount: texts.length,
        dignityTables: dignities,
        partSets,
        houseSystems: HOUSE_SYSTEMS,
      };
    },
  },
  {
    name: 'list_databases',
    description: 'Показать список баз карт (.zbs) в C:\\ZET 9\\DBase.',
    inputSchema: { type: 'object', properties: {} },
    handler: async () => listDatabases(),
  },
  {
    name: 'list_charts',
    description: 'Показать карты из базы ZET 9 (.zbs) с необязательным фильтром по имени/городу.',
    inputSchema: {
      type: 'object',
      properties: {
        database: { type: 'string', description: 'Имя базы без или с .zbs (по умолчанию !Текущая)' },
        query: { type: 'string', description: 'Подстрока поиска' },
      },
    },
    handler: async (args) => listCharts(args.database || '!Текущая', args.query || ''),
  },
  {
    name: 'get_chart',
    description: 'Найти и вернуть одну карту из баз C:\\ZET 9\\DBase по имени.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' },
        database: { type: 'string' },
      },
    },
    handler: async (args) => getChart(args.name, args.database),
  },
  {
    name: 'save_chart',
    description: 'Сохранить новую карту в базу C:\\ZET 9\\DBase\\*.zbs (кодировка Windows-1251).',
    inputSchema: {
      type: 'object',
      required: ['name', 'date', 'time'],
      properties: {
        database: { type: 'string', description: 'База назначения (по умолчанию !Текущая)' },
        name: { type: 'string' },
        date: { type: 'string' },
        time: { type: 'string' },
        tz: { type: 'string' },
        city: { type: 'string' },
        lat: { type: ['number', 'string'] },
        lon: { type: ['number', 'string'] },
        gender: { type: 'string' },
        comment: { type: 'string' },
      },
    },
    handler: async (args) => {
      const resolved = await resolveChartInput(args);
      return saveChart(resolved, args.database || '!Текущая');
    },
  },
  {
    name: 'open_in_zet',
    description: 'Записать карту в C:\\ZET 9\\Charts\\chart.dat и открыть её визуально в окне программы ZET 9 (zet.exe /RunD).',
    inputSchema: CHART_INPUT_SCHEMA,
    handler: async (args) => {
      const resolved = await resolveChartInput(args);
      return openInZet(resolved);
    },
  },
  {
    name: 'search_city',
    description: 'Поиск города в бинарном атласе C:\\ZET 9\\ATLAS (14 164 города, русский и английский).',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    handler: async (args) => searchCity(args.query, args.limit || 15),
  },
  {
    name: 'lookup_timezone',
    description: 'Получить исторический часовой пояс и переходы летнего/зимнего времени прямо из C:\\ZET 9\\Zones\\tables.dat для города (по ATLAS) или кода зоны, плюс сверку с IANA.',
    inputSchema: {
      type: 'object',
      required: ['city'],
      properties: {
        city: { type: 'string', description: 'Название города в C:\\ZET 9\\ATLAS (например, Санкт-Петербург, Москва, New York)' },
        date: { type: 'string', description: 'Дата (YYYY-MM-DD или DD.MM.YYYY)' },
        time: { type: 'string', description: 'Местное время (HH:MM)' },
        includeHistory: { type: 'boolean', description: 'Вернуть список последних/всех переходов из таблицы ZET 9' },
      },
    },
    handler: async (args) => {
      const found = searchCity(args.city, 1);
      if (found.results.length === 0) throw new Error(`City not found in ZET 9 ATLAS: ${args.city}`);
      const c = found.results[0];
      const dateStr = args.date || new Date().toISOString().slice(0, 10);
      const timeStr = args.time || '12:00';
      const zetTz = resolveZetTimezone(c.zoneCode, dateStr, timeStr, c.lon);
      let ianaTz = null;
      if (c.suggestedIanaTz) {
        try {
          const r = resolveTzOffsetForDate(c.suggestedIanaTz, dateStr, timeStr);
          ianaTz = { iana: c.suggestedIanaTz, offsetHours: r.offsetHours };
        } catch { }
      }
      const recommended = (zetTz && !zetTz.isAfterLastTransition)
        ? { offsetHours: zetTz.offsetHours, source: `zet9-zones:${zetTz.indexTag}` }
        : (ianaTz ? { offsetHours: ianaTz.offsetHours, source: `iana-after-zet-table:${ianaTz.iana}` } : (zetTz ? { offsetHours: zetTz.offsetHours, source: `zet9-zones:${zetTz.indexTag}` } : null));
      const out = {
        city: { nameRu: c.nameRu, nameEn: c.nameEn, countryRu: c.countryRu, lat: c.lat, lon: c.lon, zoneCode: c.zoneCode },
        queryMoment: { date: dateStr, time: timeStr },
        recommended,
        zet9: zetTz,
        iana: ianaTz,
      };
      if (args.includeHistory) {
        const tbl = getZoneTable(c.zoneCode);
        out.history = tbl ? tbl.transitions.filter((t) => t.year < 9000).slice(-25) : [];
      }
      return out;
    },
  },
  {
    name: 'calculate_natal',
    description: 'Построить натальную карту через C:\\ZET 9\\swedll32.dll: планеты, узлы, Лилит, астероиды, дома, углы, управители, баланс стихий/крестов, аспекты по Натал.a2, конфигурации, опционально жребии, звёзды и толкования Сакояна.',
    inputSchema: {
      type: 'object',
      required: ['chart'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        houseSystem: { type: 'string', description: 'Код системы домов: P (Placidus), K (Koch), W (Whole Sign), E (Equal), R (Regiomontanus) и т.д.' },
        bodies: { type: 'array', items: { type: 'string' } },
        aspectSet: { type: 'string', description: 'Набор аспектов из ASPECTS (по умолчанию Натал.a2)' },
        majorOnly: { type: 'boolean' },
        includeInterpretations: { type: 'boolean' },
        includeParts: { type: 'boolean' },
        includeStars: { type: 'boolean' },
      },
    },
    handler: async (args) => calculateNatal(args.chart, args),
  },
  {
    name: 'calculate_dignities',
    description: 'Рассчитать эссенциальные и акцидентальные достоинства (афетику) по таблицам ZET 9 (термы, триплицитеты, деканы), взаимные рецепции и самую сильную/слабую планету.',
    inputSchema: {
      type: 'object',
      required: ['chart'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        houseSystem: { type: 'string' },
        termsTable: { type: 'string', description: 'Ptolemy.ter, Egyptians.ter, Lilly.ter, Beruni.ter и др.' },
        triplicityTable: { type: 'string', description: 'Ptolemy.trr, Dorotean.trr, Morin.trr' },
        decansTable: { type: 'string', description: 'Chaldean.dec, Hindu.dec, Manilius.dec, Modern.dec' },
      },
    },
    handler: async (args) => calculateDignities(args.chart, args),
  },
  {
    name: 'calculate_parts',
    description: 'Рассчитать жребии / арабские точки по формулам из C:\\ZET 9\\Parses\\*.prs.',
    inputSchema: {
      type: 'object',
      required: ['chart'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        partSet: { type: 'string', description: 'Parts.prs, Беруни.prs, Глоба.prs, Паулус.prs, Романов.prs, !Жребии.prs' },
        houseSystem: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    handler: async (args) => calculatePartsForChart(args.chart, args),
  },
  {
    name: 'calculate_fixed_stars',
    description: 'Найти соединения планет и углов натальной карты с неподвижными звёздами из C:\\ZET 9\\Swiss\\fixstars.cat.',
    inputSchema: {
      type: 'object',
      required: ['chart'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        maxOrb: { type: 'number', description: 'Максимальный орбис в градусах (по умолчанию 1.2)' },
        houseSystem: { type: 'string' },
      },
    },
    handler: async (args) => calculateFixedStarsForChart(args.chart, args),
  },
  {
    name: 'calculate_transits',
    description: 'Рассчитать транзиты к натальной карте за период (точное время входа, пика и выхода, с учётом ретроградности) по орбисам Транзит.a2.',
    inputSchema: {
      type: 'object',
      required: ['chart', 'startDate', 'endDate'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        startDate: { type: 'string' },
        endDate: { type: 'string' },
        tz: { type: 'string', description: 'Часовой пояс вывода (по умолчанию пояс натала)' },
        transitBodies: { type: 'array', items: { type: 'string' } },
        natalBodies: { type: 'array', items: { type: 'string' } },
        aspectSet: { type: 'string' },
        majorOnly: { type: 'boolean' },
        includeAngles: { type: 'boolean' },
        includeInterpretations: { type: 'boolean' },
        textFile: { type: 'string', description: 'Globa. Transit.txt или Transit - Business.txt' },
        limit: { type: 'number' },
      },
    },
    handler: async (args) => calculateTransits(args.chart, args.startDate, args.endDate, args),
  },
  {
    name: 'calculate_return',
    description: 'Рассчитать соляр (Sun), лунар (Moon) или возвращение любой планеты (например, Saturn).',
    inputSchema: {
      type: 'object',
      required: ['chart'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        body: { type: 'string', description: 'Sun (соляр), Moon (лунар), Saturn, Jupiter и др.' },
        yearOrDate: { type: ['number', 'string'], description: 'Год для соляра или стартовая дата для лунара/возвращения' },
        lat: { type: ['number', 'string'] },
        lon: { type: ['number', 'string'] },
        tz: { type: 'string' },
        houseSystem: { type: 'string' },
      },
    },
    handler: async (args) => calculateReturn(args.chart, args.body || 'Sun', args.yearOrDate, args),
  },
  {
    name: 'calculate_progressions',
    description: 'Рассчитать вторичные прогрессии (1 день = 1 год) на заданную дату.',
    inputSchema: {
      type: 'object',
      required: ['chart', 'targetDate'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        targetDate: { type: 'string' },
        targetTime: { type: 'string' },
        houseSystem: { type: 'string' },
      },
    },
    handler: async (args) => calculateProgressions(args.chart, args.targetDate, args),
  },
  {
    name: 'calculate_directions',
    description: 'Рассчитать дирекции солнечной дуги (solar_arc) или символические (symbolic, 1° = 1 год).',
    inputSchema: {
      type: 'object',
      required: ['chart', 'targetDate'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        targetDate: { type: 'string' },
        method: { type: 'string', enum: ['solar_arc', 'symbolic'] },
        maxOrb: { type: 'number' },
        houseSystem: { type: 'string' },
      },
    },
    handler: async (args) => calculateDirections(args.chart, args.targetDate, args),
  },
  {
    name: 'calculate_forecast',
    description: 'Комплексный прогноз на период: транзиты (с толкованиями ZET 9) + вторичные прогрессии + дирекции солнечной дуги + затмения + фаза Луны.',
    inputSchema: {
      type: 'object',
      required: ['chart', 'startDate', 'endDate'],
      properties: {
        chart: CHART_INPUT_SCHEMA,
        startDate: { type: 'string' },
        endDate: { type: 'string' },
        tz: { type: 'string' },
        majorOnly: { type: 'boolean' },
        textFile: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    handler: async (args) => calculateForecast(args.chart, args.startDate, args.endDate, args),
  },
  {
    name: 'calculate_synastry',
    description: 'Совместимость (синастрия) двух карт: взаимные аспекты, планеты в домах партнёра, баланс гармонии и напряжения.',
    inputSchema: {
      type: 'object',
      required: ['chartA', 'chartB'],
      properties: {
        chartA: CHART_INPUT_SCHEMA,
        chartB: CHART_INPUT_SCHEMA,
        houseSystem: { type: 'string' },
        majorOnly: { type: 'boolean' },
        orbScale: { type: 'number' },
      },
    },
    handler: async (args) => calculateSynastry(args.chartA, args.chartB, args),
  },
  {
    name: 'calculate_composite',
    description: 'Композитная карта (midpoint) или карта Дэвисона (davison) для пары.',
    inputSchema: {
      type: 'object',
      required: ['chartA', 'chartB'],
      properties: {
        chartA: CHART_INPUT_SCHEMA,
        chartB: CHART_INPUT_SCHEMA,
        method: { type: 'string', enum: ['midpoint', 'davison'] },
        houseSystem: { type: 'string' },
      },
    },
    handler: async (args) => calculateComposite(args.chartA, args.chartB, args),
  },
  {
    name: 'get_current_sky',
    description: 'Текущее небо и лунный календарь: планеты, фаза Луны, освещённость, Луна без курса, примерный лунный день, восход/закат, планетарный час, ретроградные планеты.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string' },
        time: { type: 'string' },
        tz: { type: 'string' },
        lat: { type: ['number', 'string'] },
        lon: { type: ['number', 'string'] },
      },
    },
    handler: async (args) => getCurrentSky(args),
  },
  {
    name: 'calculate_eclipses',
    description: 'Ближайшие солнечные и лунные затмения (Swiss Ephemeris) и проверка попаданий на натальную карту.',
    inputSchema: {
      type: 'object',
      required: ['startDate'],
      properties: {
        startDate: { type: 'string' },
        count: { type: 'number' },
        chart: CHART_INPUT_SCHEMA,
      },
    },
    handler: async (args) => calculateEclipses(args.startDate, args.count || 6, args.chart || null),
  },
  {
    name: 'find_election_windows',
    description: 'Элекция: поиск удачных и неудачных окон времени в диапазоне дат (учёт Луны без курса, фазы, аспектов, ретроградности и опционально натала).',
    inputSchema: {
      type: 'object',
      required: ['startDate', 'endDate'],
      properties: {
        startDate: { type: 'string' },
        endDate: { type: 'string' },
        tz: { type: 'string' },
        stepHours: { type: 'number' },
        focus: { type: 'string', enum: ['general', 'business', 'love', 'travel'] },
        preferWaxing: { type: 'boolean' },
        natal: CHART_INPUT_SCHEMA,
        limit: { type: 'number' },
      },
    },
    handler: async (args) => findElectionWindows(args.startDate, args.endDate, args),
  },
  {
    name: 'list_texts',
    description: 'Список русских библиотек толкований в C:\\ZET 9\\LANGUAGE\\Russian\\Txt.',
    inputSchema: { type: 'object', properties: {} },
    handler: async () => listTexts(),
  },
  {
    name: 'lookup_interpretation',
    description: 'Получить толкование по ключу из конкретной книги ZET 9 (например, Sakoyan. Planet in sign.txt и ключ 01.01, либо Globa. Transit.txt и ключ SOL.CNJ.MON).',
    inputSchema: {
      type: 'object',
      required: ['file', 'key'],
      properties: {
        file: { type: 'string' },
        key: { type: 'string' },
      },
    },
    handler: async (args) => lookupInterpretation(args.file, args.key),
  },
  {
    name: 'search_interpretations',
    description: 'Полнотекстовый поиск по всем русским книгам толкований C:\\ZET 9\\LANGUAGE\\Russian\\Txt.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string' },
        fileFilter: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    handler: async (args) => searchInterpretations(args.query, args.fileFilter || '', args.limit || 10),
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

function writeMsg(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  try {
    if (method === 'initialize') {
      const proto = params?.protocolVersion || '2024-11-05';
      writeMsg({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: proto,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }
    if (method === 'notifications/initialized' || isNotification) {
      return;
    }
    if (method === 'ping') {
      writeMsg({ jsonrpc: '2.0', id, result: {} });
      return;
    }
    if (method === 'tools/list') {
      writeMsg({
        jsonrpc: '2.0',
        id,
        result: {
          tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        },
      });
      return;
    }
    if (method === 'tools/call') {
      const tool = TOOL_MAP.get(params?.name);
      if (!tool) {
        writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Unknown tool: ${params?.name}` }],
            isError: true,
          },
        });
        return;
      }
      try {
        const out = await tool.handler(params?.arguments || {});
        writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
            isError: false,
          },
        });
      } catch (err) {
        writeMsg({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ error: err.message }, null, 2) }],
            isError: true,
          },
        });
      }
      return;
    }
    if (method === 'resources/list') {
      writeMsg({ jsonrpc: '2.0', id, result: { resources: [] } });
      return;
    }
    if (method === 'prompts/list') {
      writeMsg({ jsonrpc: '2.0', id, result: { prompts: [] } });
      return;
    }
    writeMsg({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    if (!isNotification) {
      writeMsg({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err.message || 'Internal error' },
      });
    }
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch (err) {
    process.stderr.write(`[astrozet-mcp] invalid JSON: ${err.message}\n`);
    return;
  }
  handleRequest(msg);
});

const shutdown = async () => {
  await sweph.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('close', shutdown);
