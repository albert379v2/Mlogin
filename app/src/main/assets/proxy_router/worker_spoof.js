// Shared ServiceWorker bootstrap generator for VaultTab background script.
// Loaded only in the WebExtension background scope (never exposed to pages).
(function() {
  function applyServiceWorkerSpoof(g, c) {
    try {
      if (!g || g.__vaultWorkerPatched) return;
      g.__vaultWorkerPatched = true;

      const fnMap = new g.WeakMap();
      const origFnToStr = (g.Function && g.Function.prototype && typeof g.Function.prototype.toString === "function")
        ? g.Function.prototype.toString
        : null;
      let sample = "";
      try { sample = origFnToStr ? origFnToStr.call(origFnToStr) : ""; } catch (e) {}
      const tail = sample.indexOf("{\n") >= 0 ? "() {\n    [native code]\n}" : "() { [native code] }";
      const mark = function(fn, name) {
        if (typeof fn !== "function") return fn;
        const label = typeof name === "string" ? name : (fn.name || "");
        try { g.Object.defineProperty(fn, "name", { value: label, configurable: true }); } catch (e) {}
        try { fnMap.set(fn, "function " + label + tail); } catch (e) {}
        return fn;
      };
      if (origFnToStr) {
        const wrappedToStr = function() {
          if (fnMap.has(this)) return fnMap.get(this);
          return origFnToStr.apply(this, arguments);
        };
        mark(wrappedToStr, "toString");
        try {
          g.Object.defineProperty(g.Function.prototype, "toString", {
            value: wrappedToStr, writable: true, enumerable: false, configurable: true
          });
        } catch (e) {}
      }

      const defWGetter = function(proto, prop, getter) {
        if (!proto) return;
        const origDesc = g.Object.getOwnPropertyDescriptor(proto, prop);
        const fn = mark(function() { return getter(this, origDesc); }, "get " + prop);
        try {
          g.Object.defineProperty(proto, prop, {
            get: fn,
            enumerable: origDesc ? origDesc.enumerable : true,
            configurable: true
          });
        } catch (e) {}
      };

      const hasExplicitLoc = function(loc) {
        return loc !== undefined && loc !== null && !(g.Array.isArray(loc) && loc.length === 0);
      };
      const effLoc = function(loc) {
        return (!hasExplicitLoc(loc) && c.localeCode) ? c.localeCode : loc;
      };

      const navProto = (g.WorkerNavigator && g.WorkerNavigator.prototype)
        ? g.WorkerNavigator.prototype
        : (g.navigator || null);
      if (navProto) {
        defWGetter(navProto, "language", function(self, orig) {
          if (c.localeCode) return c.localeCode;
          return orig && orig.get ? orig.get.call(self) : "en-US";
        });
        defWGetter(navProto, "languages", function(self, orig) {
          if (c.localeCode) {
            const base = c.localeCode.split("-")[0];
            return g.Object.freeze(base && base !== c.localeCode ? [c.localeCode, base] : [c.localeCode]);
          }
          return orig && orig.get ? orig.get.call(self) : ["en-US", "en"];
        });
        defWGetter(navProto, "platform", function(self, orig) {
          if (c.antiFingerprint && c.platform) return c.platform;
          return orig && orig.get ? orig.get.call(self) : "Linux armv8l";
        });
        defWGetter(navProto, "hardwareConcurrency", function(self, orig) {
          if (c.antiFingerprint && c.hardwareConcurrency > 0) return c.hardwareConcurrency;
          return orig && orig.get ? orig.get.call(self) : 8;
        });
      }

      if (g.Intl && g.Intl.DateTimeFormat && g.Intl.DateTimeFormat.prototype) {
        const OrigDTF = g.Intl.DateTimeFormat;
        const origResolved = OrigDTF.prototype.resolvedOptions;
        const OrigDate = g.Date;
        const origGetTime = OrigDate && OrigDate.prototype ? OrigDate.prototype.getTime : null;
        const origSetTime = OrigDate && OrigDate.prototype ? OrigDate.prototype.setTime : null;
        const origOffset = OrigDate && OrigDate.prototype ? OrigDate.prototype.getTimezoneOffset : null;
        const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const WEEKDAY_IDX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        const dtfCache = new g.Map();

        const getFmt = function(tz) {
          if (dtfCache.has(tz)) return dtfCache.get(tz);
          try {
            const fmt = new OrigDTF("en-US", {
              timeZone: tz, era: "short", hour12: false, hourCycle: "h23",
              weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
              hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "long"
            });
            dtfCache.set(tz, fmt);
            return fmt;
          } catch (e) {
            dtfCache.set(tz, null);
            return null;
          }
        };

        const hasExpTzStr = function(str) {
          const s = String(str || "").trim();
          if (!s) return true;
          if (/^[+-]?\d{4,6}(-\d{2}(-\d{2})?)?$/.test(s)) return true;
          if (/(?:Z|[+-]\d{2}:?\d{2}|\b(?:UTC|GMT|[ECMP][SD]T)\b)\s*$/i.test(s)) return true;
          if (/\bGMT[+-]\d{2,4}\b/i.test(s)) return true;
          return false;
        };

        const getParts = function(dateOrMs, tz) {
          try {
            const ms = typeof dateOrMs === "number" ? dateOrMs : origGetTime.call(dateOrMs);
            if (!g.Number.isFinite(ms)) return null;
            const fmt = getFmt(tz);
            if (!fmt) return null;
            const parts = fmt.formatToParts(new OrigDate(ms));
            const m = {};
            for (let i = 0; i < parts.length; i++) m[parts[i].type] = parts[i].value;
            let y = g.Number(m.year);
            if (m.era && /^b/i.test(m.era) && g.Number.isFinite(y)) y = 1 - y;
            const mo = g.Number(m.month);
            const d = g.Number(m.day);
            const hrRaw = g.Number(m.hour);
            const hr = hrRaw === 24 ? 0 : hrRaw;
            const mi = g.Number(m.minute);
            const sc = g.Number(m.second);
            if (!g.Number.isFinite(y) || !g.Number.isFinite(mo) || !g.Number.isFinite(d) ||
                !g.Number.isFinite(hr) || !g.Number.isFinite(mi) || !g.Number.isFinite(sc)) return null;
            const asUtc = new OrigDate(0);
            asUtc.setUTCFullYear(y, mo - 1, d);
            asUtc.setUTCHours(hr, mi, sc, 0);
            const trunc = g.Math.floor(ms / 1000) * 1000;
            const offsetMin = g.Math.round((trunc - origGetTime.call(asUtc)) / 60000);
            const wd = m.weekday || "";
            const wdIdx = g.Object.prototype.hasOwnProperty.call(WEEKDAY_IDX, wd) ? WEEKDAY_IDX[wd] : asUtc.getUTCDay();
            return {
              year: y, month: mo, day: d, hour: hr, minute: mi, second: sc,
              weekday: wd || ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][wdIdx],
              weekdayIdx: wdIdx, offsetMin: offsetMin, tzName: m.timeZoneName || tz
            };
          } catch (e) { return null; }
        };

        const pad2 = function(n) { return n < 10 ? "0" + n : String(n); };
        const pad4 = function(n) { return n < 0 ? "-" + String(g.Math.abs(n)).padStart(4, "0") : String(n).padStart(4, "0"); };
        const fmtGmt = function(off) {
          const s = off <= 0 ? "+" : "-";
          const a = g.Math.abs(off);
          return "GMT" + s + pad2(g.Math.floor(a / 60)) + pad2(a % 60);
        };
        const fmtDate = function(zp) { return zp.weekday + " " + MONTH_SHORT[zp.month - 1] + " " + pad2(zp.day) + " " + pad4(zp.year); };
        const fmtTime = function(zp) { return pad2(zp.hour) + ":" + pad2(zp.minute) + ":" + pad2(zp.second) + " " + fmtGmt(zp.offsetMin) + " (" + zp.tzName + ")"; };

        if (origResolved) {
          OrigDTF.prototype.resolvedOptions = mark(function() {
            const res = origResolved.call(this);
            if (c.timezone && !this.__vaultHasExplicitTz) res.timeZone = c.timezone;
            return res;
          }, "resolvedOptions");
        }

        const WDTF = function(locales, options) {
          const hasExpTz = options && options.timeZone !== undefined;
          const nextOpts = (c.timezone && !hasExpTz) ? g.Object.assign({}, options || {}, { timeZone: c.timezone }) : options;
          const nextLoc = effLoc(locales);
          let inst;
          try { inst = new OrigDTF(nextLoc, nextOpts); } catch (e) { inst = new OrigDTF(locales, nextOpts); }
          try { g.Object.defineProperty(inst, "__vaultHasExplicitTz", { value: !!hasExpTz }); } catch (e) {}
          return inst;
        };
        WDTF.prototype = OrigDTF.prototype;
        WDTF.supportedLocalesOf = mark(OrigDTF.supportedLocalesOf.bind(OrigDTF), "supportedLocalesOf");
        mark(WDTF, "DateTimeFormat");
        try { g.Intl.DateTimeFormat = WDTF; } catch (e) {}

        if (OrigDate && OrigDate.prototype && origGetTime && origOffset) {
          const DP = OrigDate.prototype;
          DP.getTimezoneOffset = mark(function() {
            const ms = origGetTime.call(this);
            if (c.timezone && g.Number.isFinite(ms)) {
              const zp = getParts(ms, c.timezone);
              if (zp !== null) return zp.offsetMin;
            }
            return origOffset.call(this);
          }, "getTimezoneOffset");
          const origToStr = DP.toString;
          if (origToStr) {
            DP.toString = mark(function() {
              const ms = origGetTime.call(this);
              if (c.timezone && g.Number.isFinite(ms)) {
                const zp = getParts(ms, c.timezone);
                if (zp !== null) return fmtDate(zp) + " " + fmtTime(zp);
              }
              return origToStr.call(this);
            }, "toString");
          }
          const origToDS = DP.toDateString;
          if (origToDS) {
            DP.toDateString = mark(function() {
              const ms = origGetTime.call(this);
              if (c.timezone && g.Number.isFinite(ms)) {
                const zp = getParts(ms, c.timezone);
                if (zp !== null) return fmtDate(zp);
              }
              return origToDS.call(this);
            }, "toDateString");
          }
          const origToTS = DP.toTimeString;
          if (origToTS) {
            DP.toTimeString = mark(function() {
              const ms = origGetTime.call(this);
              if (c.timezone && g.Number.isFinite(ms)) {
                const zp = getParts(ms, c.timezone);
                if (zp !== null) return fmtTime(zp);
              }
              return origToTS.call(this);
            }, "toTimeString");
          }
          const wrapLocM = function(name) {
            const om = DP[name];
            if (!om) return;
            DP[name] = mark(function(locales, options) {
              const ms = origGetTime.call(this);
              if (g.Number.isFinite(ms)) {
                const nl = effLoc(locales);
                const hasExp = options && typeof options === "object" && options.timeZone !== undefined;
                const addTz = !!(c.timezone && !hasExp && (options === undefined || options === null || typeof options === "object"));
                if (addTz || nl !== locales) {
                  const no = addTz ? g.Object.assign({}, options || {}, { timeZone: c.timezone }) : options;
                  try { return om.call(this, nl, no); } catch (e) {}
                }
              }
              return om.apply(this, arguments);
            }, name);
          };
          wrapLocM("toLocaleString");
          wrapLocM("toLocaleDateString");
          wrapLocM("toLocaleTimeString");
          const wrapG = function(name, ex) {
            const og = DP[name];
            if (!og) return;
            DP[name] = mark(function() {
              const ms = origGetTime.call(this);
              if (c.timezone && g.Number.isFinite(ms)) {
                const zp = getParts(ms, c.timezone);
                if (zp !== null) return ex(zp);
              }
              return og.call(this);
            }, name);
          };
          wrapG("getFullYear", function(zp) { return zp.year; });
          wrapG("getYear", function(zp) { return zp.year - 1900; });
          wrapG("getMonth", function(zp) { return zp.month - 1; });
          wrapG("getDate", function(zp) { return zp.day; });
          wrapG("getDay", function(zp) { return zp.weekdayIdx; });
          wrapG("getHours", function(zp) { return zp.hour; });
          wrapG("getMinutes", function(zp) { return zp.minute; });
          wrapG("getSeconds", function(zp) { return zp.second; });

          const adjLocalMs = function(t0, tz) {
            if (!tz || !g.Number.isFinite(t0)) return t0;
            const rOff = origOffset.call(new OrigDate(t0));
            const zp1 = getParts(t0, tz);
            if (zp1 === null || zp1.offsetMin === rOff) return t0;
            let adj = t0 + (zp1.offsetMin - rOff) * 60000;
            const zp2 = getParts(adj, tz);
            if (zp2 !== null && zp2.offsetMin !== zp1.offsetMin) adj = t0 + (zp2.offsetMin - rOff) * 60000;
            return adj;
          };

          const origParseW = OrigDate.parse;
          if (typeof origParseW === "function") {
            const wp = mark(function(ds) {
              const t0 = origParseW.apply(OrigDate, arguments);
              if (c.timezone && arguments.length >= 1 && typeof ds === "string" && g.Number.isFinite(t0) && !hasExpTzStr(ds)) {
                return adjLocalMs(t0, c.timezone);
              }
              return t0;
            }, "parse");
            try { g.Object.defineProperty(OrigDate, "parse", { value: wp, writable: true, enumerable: false, configurable: true }); } catch (e) {}
          }

          if (typeof g.Proxy === "function" && origSetTime) {
            try {
              const WDate = new g.Proxy(OrigDate, {
                apply: function() { return DP.toString.call(new OrigDate()); },
                construct: function(target, args, newTarget) {
                  const inst = g.Reflect.construct(target, args, newTarget);
                  if (c.timezone) {
                    const needsAdj =
                      args.length >= 2 ||
                      (args.length === 1 && typeof args[0] === "string" && !hasExpTzStr(args[0]));
                    if (needsAdj) {
                      const t0 = origGetTime.call(inst);
                      const adj = adjLocalMs(t0, c.timezone);
                      if (adj !== t0) origSetTime.call(inst, adj);
                    }
                  }
                  return inst;
                }
              });
              mark(WDate, "Date");
              g.Date = WDate;
              try { g.Object.defineProperty(DP, "constructor", { value: WDate, writable: true, enumerable: false, configurable: true }); } catch (e) {}
            } catch (e) {}
          }
        }

        const wrapIC = function(name) {
          if (!g.Intl || typeof g.Intl[name] !== "function") return;
          const OC = g.Intl[name];
          const WC = function(locales, options) {
            const nl = effLoc(locales);
            try { return new OC(nl, options); } catch (e) { return new OC(locales, options); }
          };
          WC.prototype = OC.prototype;
          if (typeof OC.supportedLocalesOf === "function") {
            WC.supportedLocalesOf = mark(OC.supportedLocalesOf.bind(OC), "supportedLocalesOf");
          }
          mark(WC, name);
          try { g.Intl[name] = WC; } catch (e) {}
        };
        wrapIC("NumberFormat");
        wrapIC("RelativeTimeFormat");
        wrapIC("PluralRules");
        wrapIC("Collator");
        wrapIC("ListFormat");
        wrapIC("DisplayNames");
        wrapIC("Segmenter");
      }
    } catch (e) {}
  }

  globalThis.__vaultTabBuildWorkerBootstrap = function(spoof) {
    if (!spoof) return "";
    const snapshot = {
      timezone: spoof.timezone || "",
      localeCode: spoof.localeCode || "",
      platform: spoof.platform || "",
      hardwareConcurrency: Number(spoof.hardwareConcurrency) || 0,
      antiFingerprint: !!spoof.antiFingerprint
    };
    if (!snapshot.timezone && !snapshot.localeCode && !snapshot.antiFingerprint) {
      return "";
    }
    return "try{(" + applyServiceWorkerSpoof.toString() + ")(self," + JSON.stringify(snapshot) + ");}catch(e){}\n";
  };
})();
