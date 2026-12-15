"use strict";
const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("zh-TW");
const signed = new Intl.NumberFormat("zh-TW", {signDisplay:"exceptZero"});
const dateText = (value) => `${value.slice(0,4)}/${value.slice(4,6)}/${value.slice(6)}`;
const cash = (value) => `NT$ ${number.format(value)}`;

if (byId("market")) {
  let current;
  let latest;
  const dateField = byId("market-date");
  const dateSearch = byId("date-search");
  const dateForm = byId("market-date-form");
  dateField.max = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Taipei",
    year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
  function setLoading(loading) {
    refresh.disabled = dateSearch.disabled = dateField.disabled = loading;
  }
  const status = byId("market-status");
  const refresh = byId("refresh");
  async function getJson(path) {
    const response = await fetch(path,{cache:"no-store"});
    if (!response.ok) throw new Error("無法載入資料");
    return response.json();
  }
  function render(data) {
    current = data;
    dateField.value = dateText(data.date).replaceAll("/","-");
    const net = data.long - data.short;
    const sign = Math.sign(data.change);
    byId("price").textContent = number.format(data.last) + " 點";
    const direction = sign > 0 ? "up" : sign < 0 ? "down" : "flat";
    byId("price").dataset.direction = direction;
    const change = document.createElement("span");
    change.dataset.direction = direction;
    change.textContent = `${signed.format(data.change)} 點`;
    byId("change").replaceChildren(`${data.month} 月契約 · `, change);
    byId("net").textContent = signed.format(net) + " 口";
    byId("positions").textContent = `多方 ${number.format(data.long)} 口 · 空方 ${number.format(data.short)} 口`;
    byId("signal").textContent = sign > 0 && net > 0 ? "偏多觀察" : sign < 0 && net < 0 ? "偏空觀察" : "分歧／持平";
    byId("explain").textContent = `近月${sign > 0 ? "上漲" : sign < 0 ? "下跌" : "持平"}，外資部位${net > 0 ? "淨多" : net < 0 ? "淨空" : "持平"}。`;
    byId("range-last").textContent = `最後成交 ${number.format(data.last)} 點`;
    byId("low").textContent = `最低 ${number.format(data.low)}`;
    byId("high").textContent = `最高 ${number.format(data.high)}`;
    const marker = data.high > data.low ? (data.last - data.low) / (data.high - data.low) : .5;
    byId("range-track").style.setProperty("--position", `${marker*100}%`);
    byId("market").hidden = false;
  }
  async function update() {
    if (refresh.disabled) return;
    setLoading(true);
    status.textContent = "正在連線期交所…";
    try {
      latest = await getJson("/api/market");
      render(latest);
      status.textContent = `最新完整資料 · ${dateText(latest.date)} · ${latest.source === "reports" ? "期交所日報" : "期交所 OpenAPI"}`;
    } catch {
      try {
        latest ??= await getJson("snapshot.json");
        render(latest);
        status.textContent = `暫時無法取得最新日報，目前顯示 ${dateText(latest.date)} 的資料。`;
      } catch {
        status.textContent = "行情無法載入，請稍後重試。";
      }
    } finally {
      setLoading(false);
    }
  }
  dateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const day = dateField.value;
    const label = day.replaceAll("-","/");
    setLoading(true);
    status.textContent = `正在查詢 ${label}…`;
    try {
      const data = await getJson("/api/market?date=" + encodeURIComponent(day));
      if (data.date !== day.replaceAll("-","")) throw new Error("資料日期不符");
      render(data);
      status.textContent = `查詢結果 · ${label} · ${data.source === "snapshot" ? "期交所日盤快照" : "期交所日報"}`;
    } catch {
      const previous = current ? `畫面仍顯示 ${dateText(current.date)} 的資料。` : "";
      status.textContent = `查不到 ${label} 的完整日報，可能是休市、資料未公布或暫時無法取得。${previous}`;
    } finally {
      setLoading(false);
    }
  });
  refresh.addEventListener("click", update);
  window.addEventListener("pageshow", event => {if (event.persisted) update();});
  update();
}

if (byId("stress-form")) {
  const contracts = {
    TX:{name:"大台 TX", point:200, initial:701000, maintenance:538000},
    MTX:{name:"小台 MTX", point:50, initial:175250, maintenance:134500},
    TMF:{name:"微台 TMF", point:10, initial:35050, maintenance:26900},
  };
  const form = byId("stress-form");
  const panels = [["MTX",1],["TMF",3]].map(([code,lots], index) => {
    const panel = document.createElement("article");
    const prefix = "case-"+index;
    panel.innerHTML = `<h2>部位 ${index+1}</h2><div class="case-fields">
      <div class="full"><label for="${prefix}-product">契約</label><select id="${prefix}-product" class="product">${Object.entries(contracts).map(([key,c])=>`<option value="${key}">${c.name}</option>`).join("")}</select></div>
      <div><label for="${prefix}-direction">方向</label><select id="${prefix}-direction" class="direction"><option value="1">做多</option><option value="-1">做空</option></select></div>
      <div><label for="${prefix}-lots">口數</label><input id="${prefix}-lots" class="lots" type="number" required min="1" max="1000" step="1" value="${lots}"></div>
      <div><label for="${prefix}-initial">每口原始保證金</label><input id="${prefix}-initial" class="initial" type="number" required min="1" max="1000000000" step="1"></div>
      <div><label for="${prefix}-maintenance">每口維持保證金</label><input id="${prefix}-maintenance" class="maintenance" type="number" required min="1" max="1000000000" step="1"></div>
      </div><div class="case-result"></div>`;
    byId("cases").append(panel);
    const field = (name) => panel.querySelector("."+name);
    const defaults = () => {
      const contract = contracts[field("product").value];
      field("initial").value = contract.initial;
      field("maintenance").value = contract.maintenance;
    };
    const requested = new URLSearchParams(location.search).get("contract");
    field("product").value = index === 0 && Object.hasOwn(contracts, requested) ? requested : code;
    defaults();
    field("product").addEventListener("input", defaults);
    return field;
  });
  function calculate() {
    const points = byId("shock-exact").valueAsNumber;
    const threshold = byId("liquidation-rate").valueAsNumber / 100;
    const capital = byId("capital").valueAsNumber;
    byId("shock-label").textContent = `${signed.format(points)} 點`;
    for (const field of panels) {
      const result = field("case-result");
      const lots = field("lots").valueAsNumber;
      const original = field("initial").valueAsNumber;
      const maintenance = field("maintenance").valueAsNumber;
      if (![byId("capital"),byId("shock-exact"),byId("liquidation-rate"),field("lots"),field("initial"),field("maintenance")].every((item)=>item.validity.valid) || maintenance > original) {
        result.textContent = "請填寫有效金額與口數，且維持保證金須小於或等於原始保證金。";
        continue;
      }
      const exposure = lots * contracts[field("product").value].point;
      const pnl = points * exposure * Number(field("direction").value);
      const equity = capital + pnl;
      const initialRequired = original * lots;
      const maintenanceRequired = maintenance * lots;
      const liquidation = Math.round(initialRequired * threshold * 100) / 100;
      const buffer = equity - maintenanceRequired;
      const direction = Number(field("direction").value) === 1 ? "再跌" : "再漲";
      const distance = (level) => equity < level ? "已低於門檻" : `${direction} ${number.format(Math.floor((equity-level)/exposure)+1)} 點即低於門檻`;
      const stage = equity < liquidation ? "低於模擬代沖銷門檻"
        : buffer < 0 ? "低於維持保證金，進入追繳警戒"
        : equity < initialRequired ? "低於原始保證金，仍達維持門檻" : "達原始保證金門檻";
      const mainRows = [
        ["這次賺賠",cash(pnl)],["帳戶剩餘金額",cash(equity)],
        ["離追繳門檻",buffer < 0 ? "已低於維持保證金" : distance(maintenanceRequired)],
      ];
      const detailRows = [
        ["每點部位損益",cash(exposure)],
        ["簡化風險指標",new Intl.NumberFormat("zh-TW",{style:"percent",maximumFractionDigits:1}).format(equity/initialRequired)],
        ["部位原始／維持保證金",`${cash(initialRequired)}／${cash(maintenanceRequired)}`],
        ["維持保證金餘裕",cash(buffer)],["補足至原始保證金的差額",cash(Math.max(0,initialRequired-equity))],
        ["模擬代沖銷權益門檻",cash(liquidation)],["距模擬代沖銷",distance(liquidation)],
      ];
      const open = result.querySelector("details")?.open;
      const list = (rows) => `<dl class="result">${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
      result.innerHTML = `<p class="risk-stage ${equity < initialRequired || equity < liquidation ? "warning" : "positive"}">${stage}</p>
        ${list(mainRows)}
        <details class="risk-details" ${open ? "open" : ""}><summary>查看保證金與風險明細</summary>${list(detailRows)}</details>
        ${capital < initialRequired ? '<p class="warning">起始權益低於此部位的原始保證金。</p>' : ''}`;
    }
  }
  form.addEventListener("submit",(event)=>event.preventDefault());
  form.addEventListener("input",(event)=>{
    if (event.target.id === "shock") byId("shock-exact").value = event.target.value;
    if (event.target.id === "shock-exact" && event.target.validity.valid) byId("shock").value = event.target.value;
    calculate();
  });
  calculate();
}
