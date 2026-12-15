const api = "https://openapi.taifex.com.tw/v1/";
const numeric = (value) => {
  const clean = String(value ?? "").replaceAll(",", "").trim();
  return /^[-+]?\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
};

export function combineMarket(quotes, institutions) {
  const datePattern = /^\d{8}$/;
  const latestPosition = new Map(institutions.filter((row) =>
    row.ContractCode === "臺股期貨" && ["外資", "外資及陸資"].includes(row.Item) && datePattern.test(row.Date)
  ).map((row) => [row.Date, row]));
  const eligible = quotes.filter((row) => row.Contract === "TX" &&
    row.TradingSession === "一般" && /^\d{6}$/.test(row["ContractMonth(Week)"]) &&
    row["ContractMonth(Week)"] >= row.Date.slice(0, 6) &&
    latestPosition.has(row.Date));
  eligible.sort((a,b) => b.Date.localeCompare(a.Date) ||
    a["ContractMonth(Week)"].localeCompare(b["ContractMonth(Week)"]));
  const quote = eligible[0];
  if (!quote) throw new Error("No aligned TX data");
  const position = latestPosition.get(quote.Date);
  const values = {
    last: numeric(quote.Last), low: numeric(quote.Low), high: numeric(quote.High),
    change: numeric(quote.Change), long: numeric(position["OpenInterest(Long)"]),
    short: numeric(position["OpenInterest(Short)"]),
  };
  if (Object.values(values).some((value) => !Number.isFinite(value)) ||
      values.low <= 0 || values.low > values.last || values.high < values.last ||
      values.long < 0 || values.short < 0) throw new Error("Invalid market data");
  return {date: quote.Date, month: quote["ContractMonth(Week)"], ...values};
}

async function load(endpoint) {
  const response = await fetch(api + endpoint, {signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error("TAIFEX unavailable");
  return response.json();
}

function reportRows(html) {
  return [...html.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gis)].map((row) =>
    [...row[1].matchAll(/<td\b[^>]*>(.*?)<\/td>/gis)].map((cell) =>
      cell[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim()));
}

export function readDailyReports(date, quotes, institutions) {
  const slashDate = date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1/$2/$3");
  if (!quotes.includes(slashDate + "&nbsp;&nbsp;08:45") ||
      !institutions.includes("日期" + slashDate)) throw new Error("Report date unavailable");
  const tx = reportRows(quotes).filter((row) => row[0] === "TX" && /^\d{6}$/.test(row[1]))
    .map((row) => ({Date:date, Contract:"TX", TradingSession:"一般", "ContractMonth(Week)":row[1],
      Last:row[5], Low:row[4], High:row[3], Volume:row[9], Change:row[6].replace(/[▲▼]/g,"")}));
  const rows = reportRows(institutions);
  const first = rows.findIndex((row) => row[1] === "臺股期貨" && row[2] === "自營商");
  const entries = first < 0 ? [] : [rows[first].slice(2), ...rows.slice(first+1,first+3)];
  const foreign = entries.find(row => ["外資","外資及陸資"].includes(row[0]) && row.length === 13);
  if (!foreign) throw new Error("Foreign positions unavailable");
  const market = combineMarket(tx, [{Date:date, ContractCode:"臺股期貨", Item:foreign[0],
    "OpenInterest(Long)":foreign[7], "OpenInterest(Short)":foreign[9]}]);
  const groups = Object.fromEntries(entries.map(row => [
    row[0].startsWith("外資") ? "外資" : row[0], numeric(row[7])-numeric(row[9]),
  ]));
  return {...market, groups, volume:numeric(tx.find(row => row["ContractMonth(Week)"] === market.month)?.Volume)};
}

export function eligibleWeekdays(now, count = 6) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Taipei",
    year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", hourCycle:"h23"}).formatToParts(now)
    .map(({type,value}) => [type,value]));
  const cursor = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
  if (Number(parts.hour) >= 15) cursor.setUTCDate(cursor.getUTCDate() + 1);
  const dates = [];
  while (dates.length < count) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    if (cursor.getUTCDay() % 6 !== 0) dates.push(cursor.toISOString().slice(0,10).replaceAll("-",""));
  }
  return dates;
}

export async function fetchReports(date) {
  const queryDate = date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1/$2/$3");
  const report = async (path, params) => {
    const url = new URL(path, "https://www.taifex.com.tw/cht/3/");
    url.search = new URLSearchParams({queryDate, ...params});
    const response = await fetch(url, {signal:AbortSignal.timeout(4500)});
    if (!response.ok) throw new Error("Daily report unavailable");
    return response.text();
  };
  const [quotes, institutions] = await Promise.all([
    report("futDailyMarketReport", {commodity_id:"TX", MarketCode:"0", queryType:"2"}),
    report("futContractsDate"),
  ]);
  return {...readDailyReports(date, quotes, institutions), source:"reports"};
}

export async function fetchMarket(now = new Date()) {
  const dates = eligibleWeekdays(now);
  const apiMarket = await Promise.all([
    load("DailyMarketReportFut"),
    load("MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate"),
  ]).then(([quotes, institutions]) => ({...combineMarket(
    quotes.filter(row => row.Date <= dates[0]), institutions), source:"openapi"})).catch(() => null);
  for (const date of dates) {
    if (apiMarket?.date === date) return apiMarket;
    const daily = await fetchReports(date).catch(() => null);
    if (daily) return daily;
  }
  if (apiMarket) return apiMarket;
  throw new Error("No complete previous session");
}

export function compareContracts(quotes) {
  const latest = quotes.filter(row => ["TX","MTX","TMF"].includes(row.Contract) &&
    row.TradingSession === "一般" && /^\d{8}$/.test(row.Date) &&
    /^\d{6}$/.test(row["ContractMonth(Week)"]) &&
    row["ContractMonth(Week)"] >= row.Date.slice(0,6))
    .sort((a,b) => b.Date.localeCompare(a.Date) ||
      a["ContractMonth(Week)"].localeCompare(b["ContractMonth(Week)"]));
  const date = latest[0]?.Date;
  const contracts = ["TX","MTX","TMF"].map(code => {
    const row = latest.find(item => item.Date === date && item.Contract === code);
    if (!row) throw new Error("Missing contract");
    return {code, month:row["ContractMonth(Week)"], last:numeric(row.Last), volume:numeric(row.Volume),
      interest:numeric(row.OpenInterest), bid:numeric(row.BestBid), ask:numeric(row.BestAsk)};
  });
  return {date,contracts};
}
async function fetchContracts() {
  return compareContracts(await load("DailyMarketReportFut"));
}

function historyCutoff(latest) {
  const year = Number(latest.slice(0,4));
  const month = Number(latest.slice(4,6)) - 1;
  const day = Number(latest.slice(6));
  const target = new Date(Date.UTC(year,month-3,1));
  const end = new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(day,end));
  return target.toISOString().slice(0,10).replaceAll("-","");
}

async function refreshHistory(base, now = new Date(), offset = 0) {
  const dates = eligibleWeekdays(now, 67);
  const cutoff = historyCutoff(dates[0]);
  const proposed = dates.filter(date=>date>=cutoff && date>base.at(-1).date);
  const batch = proposed.slice(offset,offset+12);
  const additions = [];
  for (let i=0; i<batch.length; i+=3) {
    const results = await Promise.allSettled(batch.slice(i,i+3).map(fetchReports));
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const day = result.value;
      if (Number.isFinite(day.volume) && ["外資","投信","自營商"].every(group => Number.isFinite(day.groups[group]))) {
        additions.push(day);
      }
    }
  }
  return {days:[...base, ...additions].sort((a,b)=>a.date.localeCompare(b.date)),
    next:offset+batch.length < proposed.length ? offset+batch.length : null};
}
