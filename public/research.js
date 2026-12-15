"use strict";
const el = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat("zh-TW");
const sign = new Intl.NumberFormat("zh-TW",{signDisplay:"exceptZero"});
const dateLabel = (value) => value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1/$2/$3");
async function json(path) {
  const response = await fetch(path,{cache:"no-store"});
  if (!response.ok) throw new Error("資料讀取失敗");
  return response.json();
}
function rollingQuarter(rows) {
  if (!rows.length) return rows;
  const last = rows.at(-1).date;
  const year = Number(last.slice(0,4));
  const month = Number(last.slice(4,6))-1;
  const date = new Date(Date.UTC(year,month-3,1));
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(Number(last.slice(6)),lastDay));
  const cutoff = date.toISOString().slice(0,10).replaceAll("-","");
  return rows.filter(day=>day.date>=cutoff);
}
async function loadRollingHistory() {
  const days = new Map();
  let offset = 0;
  do {
    const response = await fetch("/api/history?offset="+offset,{cache:"no-store"});
    if (!response.ok) throw new Error("歷史資料讀取失敗");
    for (const day of await response.json()) days.set(day.date,day);
    const next = response.headers.get("X-History-Next");
    offset = next === null ? null : Number(next);
  } while (Number.isInteger(offset));
  return rollingQuarter([...days.values()].sort((a,b)=>a.date.localeCompare(b.date)));
}
function cellRow(values) {
  const row = document.createElement("tr");
  for (const value of values) row.insertCell().textContent = value;
  return row;
}
if (el("history-view")) {
  const status = el("history-status");
  const refresh = el("history-refresh");
  const date = el("history-date");
  const metric = el("history-metric");
  const price = el("history-price");
  const detail = el("history-detail");
  let days = [];
  let shown = [];

  function plot(canvas, values, color, bars = false) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || !values.length) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio,ratio);
    const left = 66, right = width-14, top = 14, bottom = height-27;
    const stride = (right-left)/values.length;
    const x = i => left+(i+.5)*stride;
    const selected = shown.findIndex(day => day.date === date.value);
    const min = bars ? 0 : Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max(1,(max-min)*.12);
    const lo = bars ? 0 : min-pad;
    const hi = max+pad;
    const y = value => bottom-(value-lo)/(hi-lo)*(bottom-top);
    ctx.font = "11px system-ui";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i=0;i<4;i++) {
      const value = lo+(hi-lo)*i/3;
      ctx.fillStyle = "#53636a";
      ctx.fillText(nf.format(Math.round(value)),left-7,y(value));
      ctx.fillStyle = "#d9e5df";
      ctx.fillRect(left,y(value),right-left,1);
    }
    if (selected >= 0) {
      ctx.fillStyle="#d8efe4";
      ctx.fillRect(x(selected)-stride/2,top,stride,bottom-top);
    }
    ctx.lineWidth = 2;
    values.forEach((value,i) => {
      ctx.fillStyle = color(value);
      if (bars) {
        ctx.fillRect(x(i)-stride*.31,y(value),stride*.62,bottom-y(value));
      } else {
        if (i && !shown[i].gapBefore && (canvas !== price || shown[i-1].month === shown[i].month)) {
          ctx.strokeStyle = color(value);
          ctx.beginPath();
          ctx.moveTo(x(i-1),y(values[i-1]));
          ctx.lineTo(x(i),y(value));
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x(i),y(value),i===selected?4:2.5,0,2*Math.PI);
        ctx.fill();
      }
    });
    ctx.textBaseline = "alphabetic";
    const step = Math.max(1,Math.ceil(values.length/(width<440?4:6)));
    const ticks = [...new Set([0,...values.map((_,i)=>i).filter(i=>i%step===0 && i<values.length-2),values.length-1])];
    for (const i of ticks) {
      ctx.fillStyle = "#53636a";
      ctx.textAlign = i===0 ? "left" : i===values.length-1 ? "right" : "center";
      ctx.fillText(dateLabel(shown[i].date).slice(5),x(i),height-7);
    }
  }

  function render() {
    const index = days.findIndex(day => day.date === date.value);
    if (index < 0) return;
    const day = days[index];
    const previous = days[index-1];
    const group = metric.value;
    const volume = group === "成交量";
    const net = day.groups[group === "成交量" ? "外資" : group];
    const netGroup = volume ? "外資" : group;
    el("history-summary").textContent = `${dateLabel(day.date)} · ${day.month} 月契約`;
    const rows = [
      ["最後成交價",nf.format(day.last)+" 點"],
      ["當日漲跌",sign.format(day.change)+" 點"],
      [netGroup+"淨部位",`${net<0?"淨空":net>0?"淨多":"持平"} ${nf.format(Math.abs(net))} 口`],
      ["日盤成交量",nf.format(day.volume)+" 口"],
    ];
    el("history-metrics").replaceChildren(...rows.map(([label,value],i)=>{
      const item=document.createElement("div");
      const term=document.createElement("dt");
      const number=document.createElement("dd");
      term.textContent=label;
      number.textContent=value;
      if(i===1) number.dataset.direction=day.change>0?"up":day.change<0?"down":"flat";
      item.append(term,number);
      return item;
    }));
    el("history-groups").replaceChildren(...["外資","投信","自營商"].map(group=>cellRow([
      group,sign.format(day.groups[group]),previous && !day.gapBefore?sign.format(day.groups[group]-previous.groups[group]):"—"
    ])));
    el("history-metric-title").textContent = volume ? "日盤成交量（口）" : group+"淨部位（口）";
    el("history-scale").textContent = volume ? "柱子越高，當天成交量越大。" :
      "淨部位＝多方口數減空方口數。負值是淨空，正值是淨多。折線往上代表淨部位增加，例如淨空縮小。";
    plot(price,shown.map(d=>d.last),()=>"#3a70ab");
    plot(detail,shown.map(d=>volume?d.volume:d.groups[group]),v=>volume?"#3a70ab":v<0?"#a56a14":"#24785e",volume);
  }

  function drawHistory(data) {
    days = data;
    shown = days;
    date.replaceChildren(...shown.map(day=>new Option(dateLabel(day.date),day.date)));
    date.value=shown.at(-1).date;
    render();
  }

  async function loadHistory() {
    if (refresh.disabled) return;
    refresh.disabled = true;
    status.textContent = "正在查詢期交所日報…";
    try {
      const data = await loadRollingHistory();
      if (data.at(-1).date >= (days.at(-1)?.date ?? "")) drawHistory(data);
      status.textContent = `可用資料 · ${dateLabel(shown[0].date)} 至 ${dateLabel(shown.at(-1).date)}`;
    } catch {
      try {
        if (!days.length) drawHistory(await json("history.json"));
        status.textContent = `暫時無法更新，仍顯示至 ${dateLabel(shown.at(-1).date)} 的資料。`;
      } catch {
        status.textContent = "歷史資料無法載入，請重試。";
      }
    } finally {
      refresh.disabled = false;
    }
  }
  date.addEventListener("change",render);
  metric.addEventListener("change",render);
  for (const canvas of [price,detail]) {
    canvas.addEventListener("click",(event)=>{
      const rect=canvas.getBoundingClientRect();
      const index=Math.floor((event.clientX-rect.left-66)/(rect.width-80)*shown.length);
      if (shown[index]) {
        date.value=shown[index].date;
        render();
      }
    });
  }
  window.addEventListener("resize",render);
  refresh.addEventListener("click",loadHistory);
  window.addEventListener("pageshow",event=>{if(event.persisted) loadHistory();});
  loadHistory();
}
if (el("contracts-view")) {
  const specs={TX:["大台",200],MTX:["小台",50],TMF:["微台",10]};
  const refresh=el("refresh-contracts");
  const status=el("contracts-status");
  let current;
  function render(data) {
    current=data;
    el("contract-rows").replaceChildren(...data.contracts.map(item=>{
      const [name,point]=specs[item.code];
      const format=(v)=>Number.isFinite(v)?nf.format(v):"—";
      const spread=item.bid>0 && item.ask>=item.bid ? item.ask-item.bid : null;
      const row=cellRow([`${name} ${item.code}`,item.month,`NT$ ${nf.format(point)}`,
        item.last>0 ? `NT$ ${format(item.last*point)}`:"—",format(item.volume),format(item.interest),format(spread)]);
      const link=document.createElement("a");
      link.href=`stress.html?contract=${item.code}`;
      link.textContent="帶入試算";
      row.insertCell().append(link);
      return row;
    }));
  }
  async function update(online) {
    refresh.disabled=true;
    status.textContent="讀取契約行情中…";
    try {
      const data=await json(online?"/api/contracts":"contracts.json");
      if (current && data.date < current.date) {
        status.textContent=`期交所回傳資料較舊，保留 ${dateLabel(current.date)} 行情。`;
        return;
      }
      render(data);
      status.textContent=`${online?"期交所 OpenAPI":"期交所行情快照"} · ${dateLabel(current.date)}`;
    } catch {
      status.textContent=current?`更新失敗，保留 ${dateLabel(current.date)} 行情。`:"行情無法載入，請重試。";
    } finally {refresh.disabled=false;}
  }
  refresh.addEventListener("click",()=>update(true));
  update(false);
}

if (el("validation-results")) {
  const horizon = el("validation-horizon");
  const format = new Intl.NumberFormat("zh-TW",{style:"percent",maximumFractionDigits:2});
  const groups = ["偏多觀察","偏空觀察","分歧／持平","全樣本"];
  const status = el("validation-status");
  const refresh = el("validation-refresh");
  let days = [];
  function render() {
    const window = Number(horizon.value);
    const pairs = days.slice(0,-window).flatMap((day,i)=>{
      if (!days.slice(i+1,i+window+1).every(next=>next.month===day.month && !next.gapBefore)) return [];
      const foreign = day.groups["外資"];
      const group = day.change>0 && foreign>0 ? 0 : day.change<0 && foreign<0 ? 1 : 2;
      return [{group,ret:days[i+window].last/day.last-1}];
    });
    el("validation-results").replaceChildren(...groups.map((label,index)=>{
      const samples = index===3 ? pairs : pairs.filter(pair=>pair.group===index);
      if (!samples.length) return cellRow([label,"0","—","—"]);
      const up = samples.filter(pair=>pair.ret>0).length/samples.length;
      const average = samples.reduce((sum,pair)=>sum+pair.ret,0)/samples.length;
      const row = cellRow([label,nf.format(samples.length),format.format(up),format.format(average)]);
      const meter = document.createElement("meter");
      meter.min=0; meter.max=1; meter.value=up;
      meter.setAttribute("aria-label",label+"上漲比例");
      row.cells[2].append(meter);
      return row;
    }));
  }
  async function updateValidation() {
    if (refresh.disabled) return;
    refresh.disabled = true;
    status.textContent = "正在查詢期交所日報…";
    try {
      const data = await loadRollingHistory();
      if (!data.length) throw new Error("無可用歷史資料");
      if (data.at(-1).date >= (days.at(-1)?.date ?? "")) days = data;
      render();
      status.textContent = `可用資料 · ${dateLabel(days[0].date)} 至 ${dateLabel(days.at(-1).date)}`;
    } catch {
      try {
        if (!days.length) days = await json("history.json");
        render();
        status.textContent = `暫時無法更新，仍使用至 ${dateLabel(days.at(-1).date)} 的資料。`;
      } catch {
        status.textContent = "歷史資料無法載入，請重試。";
      }
    } finally {
      refresh.disabled = false;
    }
  }
  horizon.addEventListener("change",render);
  refresh.addEventListener("click",updateValidation);
  window.addEventListener("pageshow",event=>{if(event.persisted) updateValidation();});
  updateValidation();
}
