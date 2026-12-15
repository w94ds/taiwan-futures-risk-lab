import {fetchMarket} from "./market.mjs";
import assets from "./assets.mjs";

const media = {html:"text/html", css:"text/css", js:"text/javascript", json:"application/json"};
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/api/history") {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      if (!Number.isInteger(offset) || offset < 0 || offset > 67) {
        return Response.json({error:"Invalid history offset"}, {status:400});
      }
      const result = await refreshHistory(JSON.parse(assets["/history.json"]),new Date(),offset);
      const headers = {"Cache-Control":"no-store"};
      if (result.next !== null) headers["X-History-Next"] = String(result.next);
      if (url.searchParams.has("offset")) return Response.json(result.days,{headers});
      const last = result.days.at(-1).date;
      return Response.json(result.days.filter(day=>day.date>=historyCutoff(last)),{headers});
    }
    if (path === "/api/market" && url.searchParams.has("date")) {
      const day = url.searchParams.get("date");
      const date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(day+"T00:00:00Z") : null;
      const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Taipei",
        year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
      if (!date || isNaN(date.getTime()) || date.toISOString().slice(0,10) !== day || day > today) {
        return Response.json({error:"Invalid date"}, {status:400});
      }
      try {
        return Response.json(await fetchReports(day.replaceAll("-","")), {headers:{"Cache-Control":"no-store"}});
      } catch {
        const snapshot = JSON.parse(assets["/snapshot.json"]);
        if (snapshot.date === day.replaceAll("-","")) {
          return Response.json({...snapshot, source:"snapshot"}, {headers:{"Cache-Control":"no-store"}});
        }
        return Response.json({error:"No complete report for this date"}, {status:404,headers:{"Cache-Control":"no-store"}});
      }
    }
    if (path === "/api/market" || path === "/api/contracts") {
      try {
        return Response.json(await (path === "/api/market" ? fetchMarket() : fetchContracts()), {headers: {"Cache-Control":"no-store"}});
      } catch {
        return Response.json({error:"TAIFEX data unavailable"}, {status:502, headers: {"Cache-Control":"no-store"}});
      }
    }
    const file = path === "/" ? "/index.html" : path;
    if (!Object.hasOwn(assets, file)) return new Response("Not found", {status:404});
    if (file === "/market-mascot.webp") {
      const bytes = Uint8Array.from(atob(assets[file]), char => char.charCodeAt(0));
      return new Response(bytes, {headers:{"Content-Type":"image/webp","Cache-Control":"public, max-age=86400"}});
    }
    return new Response(assets[file], {headers: {"Content-Type": media[file.split(".").pop()]+"; charset=utf-8"}});
  },
};
