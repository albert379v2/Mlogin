(() => {
  if (window.__vaultTabProbeSent) return;
  window.__vaultTabProbeSent = true;

  const initialSpoof = window.__vaultTabPreSpoof || {
    antiFingerprint: true,
    blockWebRtc: true,
    hardwareConcurrency: 8,
    webglVendor: "Qualcomm",
    webglRenderer: "Adreno (TM) 650",
    seed: 0,
    geoMode: "PROMPT",
    geoLatitude: null,
    geoLongitude: null
  };

  function injectPageShield(initialCfg) {
    try {
      const script = document.createElement("script");
      const cfgJson = JSON.stringify(initialCfg);
      script.textContent = `(() => {
        if (window.__vaultTabPageShieldInstalled) return;
        window.__vaultTabPageShieldInstalled = true;

        const cfg = ${cfgJson};
        window.addEventListener("__vaultTabCfg", (ev) => {
          try {
            if (ev && typeof ev.detail === "string") {
              const next = JSON.parse(ev.detail);
              Object.assign(cfg, next);
            }
          } catch (e) {}
        });

        function mulberry32(a) {
          let t = a >>> 0;
          return function() {
            t += 0x6D2B79F5;
            let r = Math.imul(t ^ (t >>> 15), 1 | t);
            r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
          };
        }

        function applyDeterministicCanvasNoise(imgData, seed, width, height) {
          const data = imgData.data;
          const totalPixels = Math.floor(data.length / 4);
          if (totalPixels <= 0) return;
          const rng = mulberry32((Number(seed) ^ (width * 73856093) ^ (height * 19349663)) >>> 0);
          const steps = Math.min(24, totalPixels);
          for (let i = 0; i < steps; i++) {
            const pIdx = Math.floor(rng() * totalPixels) * 4;
            if (data[pIdx + 3] === 0) continue;
            const channel = Math.floor(rng() * 3);
            const delta = rng() > 0.5 ? 1 : -1;
            const cur = data[pIdx + channel];
            data[pIdx + channel] = cur === 255 ? 254 : (cur === 0 ? 1 : cur + delta);
          }
        }

        function patchWindow(win) {
          try {
            if (!win || win.__vaultWindowPatched) return;
            win.__vaultWindowPatched = true;

            const fnToStringMap = new WeakMap();
            const origFnToString = (win.Function && win.Function.prototype && typeof win.Function.prototype.toString === "function")
              ? win.Function.prototype.toString
              : null;
            const sampleNativeStr = (() => {
              try {
                return origFnToString ? origFnToString.call(origFnToString) : "";
              } catch (e) {
                return "";
              }
            })();
            const nativeTail = sampleNativeStr.indexOf("{\\n") >= 0
              ? "() {\\n    [native code]\\n}"
              : "() { [native code] }";

            const markNative = (fn, name) => {
              if (typeof fn !== "function") return fn;
              const label = typeof name === "string" ? name : (fn.name || "");
              try {
                Object.defineProperty(fn, "name", { value: label, configurable: true });
              } catch (e) {}
              try {
                fnToStringMap.set(fn, "function " + label + nativeTail);
              } catch (e) {}
              return fn;
            };

            if (origFnToString) {
              const wrappedToString = function() {
                if (fnToStringMap.has(this)) {
                  return fnToStringMap.get(this);
                }
                return origFnToString.apply(this, arguments);
              };
              markNative(wrappedToString, "toString");
              try {
                Object.defineProperty(win.Function.prototype, "toString", {
                  value: wrappedToString,
                  writable: true,
                  enumerable: false,
                  configurable: true
                });
              } catch (e) {}
            }

            const defGetter = (proto, prop, getter) => {
              if (!proto) return;
              const origDesc = Object.getOwnPropertyDescriptor(proto, prop);
              const getterFn = markNative(function() {
                return getter(this, origDesc);
              }, "get " + prop);
              try {
                Object.defineProperty(proto, prop, {
                  get: getterFn,
                  enumerable: origDesc ? origDesc.enumerable : true,
                  configurable: true
                });
              } catch (e) {}
            };

            const hasExplicitLocale = (locales) =>
              locales !== undefined && locales !== null &&
              !(Array.isArray(locales) && locales.length === 0);
            const effectiveLocales = (locales) =>
              (!hasExplicitLocale(locales) && cfg.localeCode) ? cfg.localeCode : locales;

            // Locale & Navigator
            if (win.Navigator && win.Navigator.prototype) {
              const NavP = win.Navigator.prototype;
              defGetter(NavP, "language", (self, orig) => {
                if (cfg.localeCode) return cfg.localeCode;
                return orig && orig.get ? orig.get.call(self) : "en-US";
              });
              defGetter(NavP, "languages", (self, orig) => {
                if (cfg.localeCode) {
                  const base = cfg.localeCode.split("-")[0];
                  return Object.freeze(base && base !== cfg.localeCode ? [cfg.localeCode, base] : [cfg.localeCode]);
                }
                return orig && orig.get ? orig.get.call(self) : ["en-US", "en"];
              });
              defGetter(NavP, "webdriver", (self, orig) => {
                if (cfg.antiFingerprint) return false;
                return orig && orig.get ? orig.get.call(self) : false;
              });
              defGetter(NavP, "platform", (self, orig) => {
                if (cfg.antiFingerprint && cfg.platform) return cfg.platform;
                return orig && orig.get ? orig.get.call(self) : "Linux armv8l";
              });
              defGetter(NavP, "hardwareConcurrency", (self, orig) => {
                if (cfg.antiFingerprint && cfg.hardwareConcurrency > 0) return cfg.hardwareConcurrency;
                return orig && orig.get ? orig.get.call(self) : 8;
              });
            }

            // Optional per-profile timezone override (keeps Intl, Date offset,
            // Date.prototype formatting/getters, Date(), and multi-arg new Date
            // aligned with the proxy IP's timezone)
            if (win.Intl && win.Intl.DateTimeFormat && win.Intl.DateTimeFormat.prototype) {
              const OrigDTF = win.Intl.DateTimeFormat;
              const origResolved = OrigDTF.prototype.resolvedOptions;
              const OrigDate = win.Date;
              const origGetTime = OrigDate && OrigDate.prototype ? OrigDate.prototype.getTime : null;
              const origSetTime = OrigDate && OrigDate.prototype ? OrigDate.prototype.setTime : null;
              const origOffset = OrigDate && OrigDate.prototype ? OrigDate.prototype.getTimezoneOffset : null;
              const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
              const WEEKDAY_TO_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
              const dtfCache = new Map();

              const getFormatter = (tz) => {
                if (dtfCache.has(tz)) return dtfCache.get(tz);
                try {
                  const fmt = new OrigDTF("en-US", {
                    timeZone: tz,
                    hour12: false,
                    hourCycle: "h23",
                    weekday: "short",
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    timeZoneName: "long"
                  });
                  dtfCache.set(tz, fmt);
                  return fmt;
                } catch (e) {
                  dtfCache.set(tz, null);
                  return null;
                }
              };

              const getZonedParts = (dateOrMs, tz) => {
                try {
                  const ms = typeof dateOrMs === "number" ? dateOrMs : origGetTime.call(dateOrMs);
                  if (!Number.isFinite(ms)) return null;
                  const fmt = getFormatter(tz);
                  if (!fmt) return null;
                  const parts = fmt.formatToParts(new OrigDate(ms));
                  const map = {};
                  for (const p of parts) map[p.type] = p.value;
                  const year = Number(map.year);
                  const month = Number(map.month);
                  const day = Number(map.day);
                  const hourRaw = Number(map.hour);
                  const hour = hourRaw === 24 ? 0 : hourRaw;
                  const minute = Number(map.minute);
                  const second = Number(map.second);
                  if (
                    !Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day) ||
                    !Number.isFinite(hour) || !Number.isFinite(minute) || !Number.isFinite(second)
                  ) {
                    return null;
                  }
                  const asUtcDate = new OrigDate(0);
                  asUtcDate.setUTCFullYear(year, month - 1, day);
                  asUtcDate.setUTCHours(hour, minute, second, 0);
                  const truncatedMs = Math.floor(ms / 1000) * 1000;
                  const offsetMin = Math.round((truncatedMs - origGetTime.call(asUtcDate)) / 60000);
                  const weekdayStr = map.weekday || "";
                  const weekdayIdx = Object.prototype.hasOwnProperty.call(WEEKDAY_TO_INDEX, weekdayStr)
                    ? WEEKDAY_TO_INDEX[weekdayStr]
                    : asUtcDate.getUTCDay();
                  return {
                    year: year,
                    month: month,
                    day: day,
                    hour: hour,
                    minute: minute,
                    second: second,
                    weekday: weekdayStr || ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekdayIdx],
                    weekdayIdx: weekdayIdx,
                    offsetMin: offsetMin,
                    tzName: map.timeZoneName || tz
                  };
                } catch (e) {
                  return null;
                }
              };

              const pad2 = (n) => (n < 10 ? "0" + n : String(n));
              const pad4 = (n) => {
                if (n < 0) return "-" + String(Math.abs(n)).padStart(4, "0");
                return String(n).padStart(4, "0");
              };
              const formatGmtOffset = (offsetMin) => {
                const sign = offsetMin <= 0 ? "+" : "-";
                const abs = Math.abs(offsetMin);
                return "GMT" + sign + pad2(Math.floor(abs / 60)) + pad2(abs % 60);
              };
              const formatDatePart = (zp) =>
                zp.weekday + " " + MONTH_SHORT[zp.month - 1] + " " + pad2(zp.day) + " " + pad4(zp.year);
              const formatTimePart = (zp) =>
                pad2(zp.hour) + ":" + pad2(zp.minute) + ":" + pad2(zp.second) + " " +
                formatGmtOffset(zp.offsetMin) + " (" + zp.tzName + ")";

              if (origResolved) {
                OrigDTF.prototype.resolvedOptions = markNative(function() {
                  const res = origResolved.call(this);
                  if (cfg.timezone && !this.__vaultHasExplicitTz) {
                    res.timeZone = cfg.timezone;
                  }
                  return res;
                }, "resolvedOptions");
              }

              const WrappedDTF = function(locales, options) {
                const hasExplicit = options && options.timeZone !== undefined;
                const nextOpts = (cfg.timezone && !hasExplicit)
                  ? Object.assign({}, options || {}, { timeZone: cfg.timezone })
                  : options;
                const nextLocales = effectiveLocales(locales);
                let inst;
                try {
                  inst = new OrigDTF(nextLocales, nextOpts);
                } catch (e) {
                  inst = new OrigDTF(locales, nextOpts);
                }
                try {
                  Object.defineProperty(inst, "__vaultHasExplicitTz", { value: !!hasExplicit });
                } catch (e) {}
                return inst;
              };
              WrappedDTF.prototype = OrigDTF.prototype;
              WrappedDTF.supportedLocalesOf = markNative(
                OrigDTF.supportedLocalesOf.bind(OrigDTF),
                "supportedLocalesOf"
              );
              markNative(WrappedDTF, "DateTimeFormat");
              try {
                win.Intl.DateTimeFormat = WrappedDTF;
              } catch (e) {}

              if (OrigDate && OrigDate.prototype && origGetTime && origOffset) {
                const DateP = OrigDate.prototype;

                DateP.getTimezoneOffset = markNative(function() {
                  const ms = origGetTime.call(this);
                  if (cfg.timezone && Number.isFinite(ms)) {
                    const zp = getZonedParts(ms, cfg.timezone);
                    if (zp !== null) return zp.offsetMin;
                  }
                  return origOffset.call(this);
                }, "getTimezoneOffset");

                const origToString = DateP.toString;
                if (origToString) {
                  DateP.toString = markNative(function() {
                    const ms = origGetTime.call(this);
                    if (cfg.timezone && Number.isFinite(ms)) {
                      const zp = getZonedParts(ms, cfg.timezone);
                      if (zp !== null) return formatDatePart(zp) + " " + formatTimePart(zp);
                    }
                    return origToString.call(this);
                  }, "toString");
                }

                const origToDateString = DateP.toDateString;
                if (origToDateString) {
                  DateP.toDateString = markNative(function() {
                    const ms = origGetTime.call(this);
                    if (cfg.timezone && Number.isFinite(ms)) {
                      const zp = getZonedParts(ms, cfg.timezone);
                      if (zp !== null) return formatDatePart(zp);
                    }
                    return origToDateString.call(this);
                  }, "toDateString");
                }

                const origToTimeString = DateP.toTimeString;
                if (origToTimeString) {
                  DateP.toTimeString = markNative(function() {
                    const ms = origGetTime.call(this);
                    if (cfg.timezone && Number.isFinite(ms)) {
                      const zp = getZonedParts(ms, cfg.timezone);
                      if (zp !== null) return formatTimePart(zp);
                    }
                    return origToTimeString.call(this);
                  }, "toTimeString");
                }

                const wrapLocaleMethod = (methodName) => {
                  const origMethod = DateP[methodName];
                  if (!origMethod) return;
                  DateP[methodName] = markNative(function(locales, options) {
                    const ms = origGetTime.call(this);
                    if (Number.isFinite(ms)) {
                      const nextLocales = effectiveLocales(locales);
                      const hasExplicit = options && typeof options === "object" && options.timeZone !== undefined;
                      const shouldAddTz = !!(cfg.timezone && !hasExplicit && (options === undefined || options === null || typeof options === "object"));
                      const shouldAddLocale = nextLocales !== locales;
                      if (shouldAddTz || shouldAddLocale) {
                        const nextOpts = shouldAddTz
                          ? Object.assign({}, options || {}, { timeZone: cfg.timezone })
                          : options;
                        try {
                          return origMethod.call(this, nextLocales, nextOpts);
                        } catch (e) {}
                      }
                    }
                    return origMethod.apply(this, arguments);
                  }, methodName);
                };
                wrapLocaleMethod("toLocaleString");
                wrapLocaleMethod("toLocaleDateString");
                wrapLocaleMethod("toLocaleTimeString");

                const wrapLocalGetter = (methodName, extractor) => {
                  const origGetter = DateP[methodName];
                  if (!origGetter) return;
                  DateP[methodName] = markNative(function() {
                    const ms = origGetTime.call(this);
                    if (cfg.timezone && Number.isFinite(ms)) {
                      const zp = getZonedParts(ms, cfg.timezone);
                      if (zp !== null) return extractor(zp);
                    }
                    return origGetter.call(this);
                  }, methodName);
                };
                wrapLocalGetter("getFullYear", (zp) => zp.year);
                wrapLocalGetter("getYear", (zp) => zp.year - 1900);
                wrapLocalGetter("getMonth", (zp) => zp.month - 1);
                wrapLocalGetter("getDate", (zp) => zp.day);
                wrapLocalGetter("getDay", (zp) => zp.weekdayIdx);
                wrapLocalGetter("getHours", (zp) => zp.hour);
                wrapLocalGetter("getMinutes", (zp) => zp.minute);
                wrapLocalGetter("getSeconds", (zp) => zp.second);

                if (typeof win.Proxy === "function" && origSetTime) {
                  try {
                    const WrappedDate = new win.Proxy(OrigDate, {
                      apply: function() {
                        return DateP.toString.call(new OrigDate());
                      },
                      construct: function(target, args, newTarget) {
                        const inst = Reflect.construct(target, args, newTarget);
                        if (cfg.timezone && args.length >= 2) {
                          const t0 = origGetTime.call(inst);
                          if (Number.isFinite(t0)) {
                            const realOff = origOffset.call(inst);
                            const zp1 = getZonedParts(t0, cfg.timezone);
                            if (zp1 !== null && zp1.offsetMin !== realOff) {
                              let adjusted = t0 + (zp1.offsetMin - realOff) * 60000;
                              const zp2 = getZonedParts(adjusted, cfg.timezone);
                              if (zp2 !== null && zp2.offsetMin !== zp1.offsetMin) {
                                adjusted = t0 + (zp2.offsetMin - realOff) * 60000;
                              }
                              origSetTime.call(inst, adjusted);
                            }
                          }
                        }
                        return inst;
                      }
                    });
                    markNative(WrappedDate, "Date");
                    win.Date = WrappedDate;
                    try {
                      Object.defineProperty(DateP, "constructor", {
                        value: WrappedDate,
                        writable: true,
                        enumerable: false,
                        configurable: true
                      });
                    } catch (e) {}
                  } catch (e) {}
                }
              }

              const wrapIntlCtor = (ctorName) => {
                if (!win.Intl || typeof win.Intl[ctorName] !== "function") return;
                const OrigCtor = win.Intl[ctorName];
                const WrappedCtor = function(locales, options) {
                  const nextLocales = effectiveLocales(locales);
                  try {
                    return new OrigCtor(nextLocales, options);
                  } catch (e) {
                    return new OrigCtor(locales, options);
                  }
                };
                WrappedCtor.prototype = OrigCtor.prototype;
                if (typeof OrigCtor.supportedLocalesOf === "function") {
                  WrappedCtor.supportedLocalesOf = markNative(
                    OrigCtor.supportedLocalesOf.bind(OrigCtor),
                    "supportedLocalesOf"
                  );
                }
                markNative(WrappedCtor, ctorName);
                try {
                  win.Intl[ctorName] = WrappedCtor;
                } catch (e) {}
              };
              wrapIntlCtor("NumberFormat");
              wrapIntlCtor("RelativeTimeFormat");
              wrapIntlCtor("PluralRules");
              wrapIntlCtor("Collator");
              wrapIntlCtor("ListFormat");
            }

            // Screen dimensions & DPR
            if (win.Screen && win.Screen.prototype) {
              const ScrP = win.Screen.prototype;
              defGetter(ScrP, "width", (self, orig) =>
                (cfg.antiFingerprint && cfg.screenWidth > 0) ? cfg.screenWidth : (orig && orig.get ? orig.get.call(self) : 393)
              );
              defGetter(ScrP, "height", (self, orig) =>
                (cfg.antiFingerprint && cfg.screenHeight > 0) ? cfg.screenHeight : (orig && orig.get ? orig.get.call(self) : 873)
              );
              defGetter(ScrP, "availWidth", (self, orig) =>
                (cfg.antiFingerprint && cfg.screenWidth > 0) ? cfg.screenWidth : (orig && orig.get ? orig.get.call(self) : 393)
              );
              defGetter(ScrP, "availHeight", (self, orig) =>
                (cfg.antiFingerprint && cfg.screenHeight > 0) ? cfg.screenHeight : (orig && orig.get ? orig.get.call(self) : 873)
              );
            }

            defGetter(win, "devicePixelRatio", (self, orig) =>
              (cfg.antiFingerprint && cfg.pixelRatio > 0) ? cfg.pixelRatio : (orig && orig.get ? orig.get.call(self) : 2.75)
            );

            // WebGL Vendor / Renderer
            const patchWebGL = (Proto) => {
              if (!Proto || !Proto.prototype || !Proto.prototype.getParameter) return;
              const origGetParam = Proto.prototype.getParameter;
              Proto.prototype.getParameter = markNative(function(param) {
                if (cfg.antiFingerprint) {
                  if (param === 37445 && cfg.webglVendor) return cfg.webglVendor;
                  if (param === 37446 && cfg.webglRenderer) return cfg.webglRenderer;
                }
                return origGetParam.apply(this, arguments);
              }, "getParameter");
            };
            patchWebGL(win.WebGLRenderingContext);
            patchWebGL(win.WebGL2RenderingContext);

            // Canvas deterministic noise (toDataURL, toBlob, getImageData)
            if (win.HTMLCanvasElement && win.HTMLCanvasElement.prototype) {
              const origToDataURL = win.HTMLCanvasElement.prototype.toDataURL;
              const origToBlob = win.HTMLCanvasElement.prototype.toBlob;

              const makeNoisyClone = (canvas) => {
                if (!cfg.antiFingerprint || !cfg.seed || canvas.width <= 0 || canvas.height <= 0) {
                  return null;
                }
                try {
                  const ctx2d = canvas.getContext("2d");
                  if (!ctx2d) return null;
                  const clone = win.document.createElement("canvas");
                  clone.width = canvas.width;
                  clone.height = canvas.height;
                  const cloneCtx = clone.getContext("2d");
                  if (!cloneCtx) return null;
                  cloneCtx.drawImage(canvas, 0, 0);
                  const img = cloneCtx.getImageData(0, 0, clone.width, clone.height);
                  applyDeterministicCanvasNoise(img, cfg.seed, clone.width, clone.height);
                  cloneCtx.putImageData(img, 0, 0);
                  return clone;
                } catch (e) {
                  return null;
                }
              };

              win.HTMLCanvasElement.prototype.toDataURL = markNative(function() {
                const clone = makeNoisyClone(this);
                if (clone) return origToDataURL.apply(clone, arguments);
                return origToDataURL.apply(this, arguments);
              }, "toDataURL");

              if (origToBlob) {
                win.HTMLCanvasElement.prototype.toBlob = markNative(function() {
                  const clone = makeNoisyClone(this);
                  if (clone) return origToBlob.apply(clone, arguments);
                  return origToBlob.apply(this, arguments);
                }, "toBlob");
              }
            }

            if (win.CanvasRenderingContext2D && win.CanvasRenderingContext2D.prototype) {
              const origGetImageData = win.CanvasRenderingContext2D.prototype.getImageData;
              win.CanvasRenderingContext2D.prototype.getImageData = markNative(function() {
                const img = origGetImageData.apply(this, arguments);
                if (cfg.antiFingerprint && cfg.seed && this.canvas && this.canvas.width > 0 && this.canvas.height > 0) {
                  try {
                    applyDeterministicCanvasNoise(img, cfg.seed, this.canvas.width, this.canvas.height);
                  } catch (e) {}
                }
                return img;
              }, "getImageData");
            }

            // AudioBuffer deterministic noise
            if (win.AudioBuffer && win.AudioBuffer.prototype && win.AudioBuffer.prototype.getChannelData) {
              const origGetChannelData = win.AudioBuffer.prototype.getChannelData;
              const noisyBuffers = new WeakSet();
              win.AudioBuffer.prototype.getChannelData = markNative(function(channel) {
                const data = origGetChannelData.apply(this, arguments);
                if (cfg.antiFingerprint && cfg.seed && data && data.length > 0 && !noisyBuffers.has(data)) {
                  noisyBuffers.add(data);
                  try {
                    const rng = mulberry32((Number(cfg.seed) + Number(channel || 0) * 31337) >>> 0);
                    const count = Math.min(16, data.length);
                    for (let i = 0; i < count; i++) {
                      const idx = Math.floor(rng() * data.length);
                      data[idx] = data[idx] + (rng() - 0.5) * 1e-6;
                    }
                  } catch (e) {}
                }
                return data;
              }, "getChannelData");
            }

            // WebRTC blocking / leak guard
            const wrapRtc = (propName) => {
              const OrigRtc = win[propName];
              if (!OrigRtc) return;
              const GuardedRtc = function(...args) {
                if (cfg.blockWebRtc) {
                  throw new win.DOMException("WebRTC disabled by VaultTab profile isolation", "NotAllowedError");
                }
                return new OrigRtc(...args);
              };
              GuardedRtc.prototype = OrigRtc.prototype;
              markNative(GuardedRtc, propName);
              try {
                win[propName] = GuardedRtc;
              } catch (e) {}
            };
            wrapRtc("RTCPeerConnection");
            wrapRtc("webkitRTCPeerConnection");
            wrapRtc("mozRTCPeerConnection");

            // Per-profile Geolocation & Permissions spoofing (never leaks real GPS
            // when geoMode is BLOCK or valid spoofed coordinates are configured)
            const hasSpoofedGeo = () =>
              typeof cfg.geoLatitude === "number" &&
              typeof cfg.geoLongitude === "number" &&
              Number.isFinite(cfg.geoLatitude) &&
              Number.isFinite(cfg.geoLongitude) &&
              cfg.geoLatitude >= -90 && cfg.geoLatitude <= 90 &&
              cfg.geoLongitude >= -180 && cfg.geoLongitude <= 180;

            const makeGeoError = (code, message) => ({
              code: code,
              message: message,
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3
            });

            const makeGeoPosition = () => ({
              coords: {
                latitude: cfg.geoLatitude,
                longitude: cfg.geoLongitude,
                accuracy: 25 + (Math.abs(Number(cfg.seed) || 0) % 40),
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null
              },
              timestamp: Date.now()
            });

            let geoDecision = null;
            let geoAskSeq = 0;
            const pendingGeoAsks = new Map();
            try {
              win.addEventListener("__vaultTabGeoAnswer", (ev) => {
                try {
                  if (!ev || typeof ev.detail !== "string") return;
                  const payload = JSON.parse(ev.detail);
                  const cb = pendingGeoAsks.get(payload.id);
                  if (!cb) return;
                  pendingGeoAsks.delete(payload.id);
                  cb(!!payload.allowed);
                } catch (e) {}
              });
            } catch (e) {}

            const askGeoPermission = (cb) => {
              const id = ++geoAskSeq;
              let settled = false;
              const finish = (allowed) => {
                if (settled) return;
                settled = true;
                pendingGeoAsks.delete(id);
                geoDecision = allowed ? "granted" : "denied";
                cb(allowed);
              };
              pendingGeoAsks.set(id, finish);
              const origin = (win.location && win.location.origin) ? win.location.origin : "";
              try {
                win.dispatchEvent(new win.CustomEvent("__vaultTabGeoAsk", {
                  detail: JSON.stringify({ id: id, origin: origin })
                }));
              } catch (e) {
                finish(false);
                return;
              }
              try {
                win.setTimeout(() => finish(false), 30000);
              } catch (e) {}
            };

            const geoTarget = (win.Geolocation && win.Geolocation.prototype)
              ? win.Geolocation.prototype
              : (win.navigator && win.navigator.geolocation ? win.navigator.geolocation : null);

            if (geoTarget) {
              const origGetCurrent = geoTarget.getCurrentPosition;
              const origWatch = geoTarget.watchPosition;
              const origClear = geoTarget.clearWatch;
              let nextVirtualWatchId = 100000;
              const watchRegistry = new Map();

              const resolveSpoofedGeo = (successCb, errorCb, watchEntry) => {
                const mode = cfg.geoMode || "PROMPT";
                if (mode === "BLOCK") {
                  const t = win.setTimeout(() => {
                    if (watchEntry) watchEntry.timer = null;
                    if (watchEntry && watchEntry.cleared) return;
                    if (typeof errorCb === "function") {
                      errorCb(makeGeoError(1, "User denied Geolocation"));
                    }
                  }, 0);
                  if (watchEntry) watchEntry.timer = t;
                  return;
                }
                if (mode === "ALLOW") {
                  const t = win.setTimeout(() => {
                    if (watchEntry) watchEntry.timer = null;
                    if (watchEntry && watchEntry.cleared) return;
                    if (typeof successCb === "function") {
                      successCb(makeGeoPosition());
                    }
                  }, 0);
                  if (watchEntry) watchEntry.timer = t;
                  return;
                }
                askGeoPermission((allowed) => {
                  if (watchEntry && watchEntry.cleared) return;
                  if (allowed) {
                    if (typeof successCb === "function") {
                      successCb(makeGeoPosition());
                    }
                  } else if (typeof errorCb === "function") {
                    errorCb(makeGeoError(1, "User denied Geolocation"));
                  }
                });
              };

              geoTarget.getCurrentPosition = markNative(function(successCb, errorCb, options) {
                if (cfg.geoMode === "BLOCK" || hasSpoofedGeo()) {
                  resolveSpoofedGeo(successCb, errorCb, null);
                  return;
                }
                if (typeof origGetCurrent === "function") {
                  return origGetCurrent.apply(this, arguments);
                }
                if (typeof errorCb === "function") {
                  win.setTimeout(() => errorCb(makeGeoError(2, "Position unavailable")), 0);
                }
              }, "getCurrentPosition");

              geoTarget.watchPosition = markNative(function(successCb, errorCb, options) {
                if (cfg.geoMode === "BLOCK" || hasSpoofedGeo()) {
                  const vid = nextVirtualWatchId++;
                  const entry = { native: false, timer: null, cleared: false, nativeId: null };
                  watchRegistry.set(vid, entry);
                  resolveSpoofedGeo(successCb, errorCb, entry);
                  return vid;
                }
                if (typeof origWatch === "function") {
                  const nativeId = origWatch.apply(this, arguments);
                  const vid = nextVirtualWatchId++;
                  watchRegistry.set(vid, { native: true, timer: null, cleared: false, nativeId: nativeId });
                  return vid;
                }
                return nextVirtualWatchId++;
              }, "watchPosition");

              geoTarget.clearWatch = markNative(function(watchId) {
                const entry = watchRegistry.get(watchId);
                if (entry) {
                  entry.cleared = true;
                  watchRegistry.delete(watchId);
                  if (entry.timer !== null) {
                    try { win.clearTimeout(entry.timer); } catch (e) {}
                  }
                  if (entry.native && typeof origClear === "function") {
                    return origClear.call(this, entry.nativeId);
                  }
                  return;
                }
                if (typeof origClear === "function") {
                  return origClear.apply(this, arguments);
                }
              }, "clearWatch");
            }

            const permProto = (win.Permissions && win.Permissions.prototype)
              ? win.Permissions.prototype
              : (win.navigator && win.navigator.permissions ? win.navigator.permissions : null);
            if (permProto && typeof permProto.query === "function") {
              const origPermQuery = permProto.query;
              const makePermStatus = (state) => ({
                name: "geolocation",
                state: state,
                onchange: null,
                addEventListener: function() {},
                removeEventListener: function() {},
                dispatchEvent: function() { return false; }
              });
              permProto.query = markNative(function(descriptor) {
                try {
                  if (descriptor && descriptor.name === "geolocation") {
                    if (cfg.geoMode === "BLOCK") {
                      return win.Promise.resolve(makePermStatus("denied"));
                    }
                    if (cfg.geoMode === "ALLOW" && hasSpoofedGeo()) {
                      return win.Promise.resolve(makePermStatus("granted"));
                    }
                    if (hasSpoofedGeo()) {
                      return win.Promise.resolve(makePermStatus(geoDecision || "prompt"));
                    }
                  }
                } catch (e) {}
                return origPermQuery.apply(this, arguments);
              }, "query");
            }

            // Propagate synchronously into dynamically created about:blank / srcdoc iframes
            if (win.HTMLIFrameElement && win.HTMLIFrameElement.prototype) {
              const cwDesc = Object.getOwnPropertyDescriptor(win.HTMLIFrameElement.prototype, "contentWindow");
              if (cwDesc && cwDesc.get) {
                Object.defineProperty(win.HTMLIFrameElement.prototype, "contentWindow", {
                  get: markNative(function() {
                    const subWin = cwDesc.get.call(this);
                    if (subWin) patchWindow(subWin);
                    return subWin;
                  }, "get contentWindow"),
                  enumerable: cwDesc.enumerable,
                  configurable: true
                });
              }
              const cdDesc = Object.getOwnPropertyDescriptor(win.HTMLIFrameElement.prototype, "contentDocument");
              if (cdDesc && cdDesc.get) {
                Object.defineProperty(win.HTMLIFrameElement.prototype, "contentDocument", {
                  get: markNative(function() {
                    const subDoc = cdDesc.get.call(this);
                    if (subDoc && subDoc.defaultView) patchWindow(subDoc.defaultView);
                    return subDoc;
                  }, "get contentDocument"),
                  enumerable: cdDesc.enumerable,
                  configurable: true
                });
              }
            }
          } catch (e) {}
        }

        patchWindow(window);
      })();`;
      (document.documentElement || document.head || document).appendChild(script);
      script.remove();
    } catch (e) {}
  }

  function pushConfigUpdate(spoof) {
    if (!spoof) return;
    try {
      window.dispatchEvent(new CustomEvent("__vaultTabCfg", { detail: JSON.stringify(spoof) }));
    } catch (e) {}
  }

  window.__vaultTabUpdateCfg = pushConfigUpdate;
  window.addEventListener("__vaultTabGeoAsk", (ev) => {
    try {
      if (!ev || typeof ev.detail !== "string") return;
      const req = JSON.parse(ev.detail);
      const reply = (allowed) => {
        try {
          window.dispatchEvent(new CustomEvent("__vaultTabGeoAnswer", {
            detail: JSON.stringify({ id: req.id, allowed: !!allowed })
          }));
        } catch (e) {}
      };
      browser.runtime
        .sendNativeMessage("proxy_router_session", {
          type: "requestGeoPermission",
          origin: req.origin || ""
        })
        .then((response) => reply(!!(response && response.allowed)))
        .catch(() => reply(false));
    } catch (e) {}
  });
  injectPageShield(initialSpoof);

  function extractCheckMyIpSnapshot() {
    try {
      const body = document.body;
      if (!body) return null;
      // Preserve line breaks while normalizing wrapped IANA timezone names (e.g. "America/\nNew_York")
      const rawText = (body.innerText || body.textContent || "")
        .replace(/\r/g, "")
        .replace(/([A-Za-z_]+)\/\s+([A-Za-z_]+)/g, "$1/$2");
      const lines = rawText.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
      const compact = lines.join(" | ");

      const afterLabel = (regex, maxLookahead = 5) => {
        for (let i = 0; i < lines.length; i++) {
          if (regex.test(lines[i])) {
            const out = [];
            for (let j = i + 1; j < Math.min(lines.length, i + 1 + maxLookahead); j++) {
              out.push(lines[j]);
            }
            return out;
          }
        }
        return [];
      };

      const scoreWord = "(Excelente|Buena|Regular|Mala|Riesgosa|Pobre|Aceptable|Sospechosa|Moderada|Baja|Alta|Good|Fair|Poor|Excellent)";

      // Overall score: "Puntuación de reputación | Estimación | 80 | Buena"
      let overallScore = null;
      let overallLabel = "";
      const overallSectionMatch = compact.match(new RegExp(`Puntuaci[oó]n de reputaci[oó]n[\\s|A-Za-zÁÉÍÓÚáéíóú·]{0,120}?(\\d{1,3})[\\s|]+${scoreWord}`, "i"));
      if (overallSectionMatch) {
        const n = Number(overallSectionMatch[1]);
        if (n >= 0 && n <= 100) {
          overallScore = n;
          overallLabel = overallSectionMatch[2];
        }
      }
      if (overallScore === null) {
        const altOverall = compact.match(new RegExp(`(\\d{1,3})\\s+de\\s+100\\s*[·|]?\\s*${scoreWord}`, "i"));
        if (altOverall) {
          const n = Number(altOverall[1]);
          if (n >= 0 && n <= 100) {
            overallScore = n;
            overallLabel = altOverall[2];
          }
        }
      }

      const parseSubScore = (labelPattern) => {
        // Matches either "Reputación de la IP | Buena | 85", "Reputación de la IP | Buena 85", or "Reputación de la IP | 85"
        const withWord = compact.match(new RegExp(`${labelPattern}[\\s|]+${scoreWord}[\\s|]+(\\d{1,3})`, "i"));
        if (withWord) {
          const n = Number(withWord[2]);
          if (n >= 0 && n <= 100) return { label: withWord[1], score: n };
        }
        const numFirst = compact.match(new RegExp(`${labelPattern}[\\s|]+(\\d{1,3})[\\s|]+${scoreWord}`, "i"));
        if (numFirst) {
          const n = Number(numFirst[1]);
          if (n >= 0 && n <= 100) return { label: numFirst[2], score: n };
        }
        const numOnly = compact.match(new RegExp(`${labelPattern}[^0-9]{0,50}(\\d{1,3})`, "i"));
        if (numOnly) {
          const n = Number(numOnly[1]);
          if (n >= 0 && n <= 100) return { label: "", score: n };
        }
        return { label: "", score: null };
      };

      const ipRep = parseSubScore("Reputaci[oó]n de la IP");
      const brRep = parseSubScore("Reputaci[oó]n del navegador");

      const ipMatch = rawText.match(/\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/);
      const ipv6Line = lines.find((l) => /Sin direcci[oó]n IPv6/i.test(l)) || "";
      const ipv4 = ipMatch ? ipMatch[1] : "";

      let location = "";
      let isp = "";
      let connectionType = "";
      const connTypeMatch = compact.match(/(Centro de datos|Residencial|M[oó]vil|Proxy|VPN|Hosting)/i);
      if (connTypeMatch) connectionType = connTypeMatch[1];

      for (const l of lines) {
        if (!location && /,\s*(Estados Unidos|M[eé]xico|Espa[nñ]a|Colombia|Argentina|Brasil|Chile|Per[uú]|Canad[aá]|Francia|Alemania|Reino Unido|United States|Mexico|Spain|Brazil|Canada|Germany|France|United Kingdom)/i.test(l) && l.length < 80) {
          location = l.replace(/·\s*$/, "").trim();
        }
        if (!isp && /(Centro de datos|Residencial|M[oó]vil)/i.test(l) && l.includes("·")) {
          isp = l.split("·")[0].trim();
        }
      }

      const issuesMatch = rawText.match(/(\d+\s+problemas?\s+encontrados?(?:\s*·\s*[^.\n]+)?)/i);
      const issuesSummary = issuesMatch ? issuesMatch[1].trim() : "";

      const tzRegex = /((?:Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)/;
      const devLines = afterLabel(/^Tu dispositivo$/i, 5);
      const ipClockLines = afterLabel(/^Tu direcci[oó]n IP$/i, 5);
      const devTzMatch = devLines.join(" ").match(tzRegex);
      const ipTzMatch = ipClockLines.join(" ").match(tzRegex);
      const tzDiffMatch = rawText.match(/(\d+(?:[.,]\d+)?\s+horas?\s+de\s+diferencia)/i);

      const pickStatus = (labelRegex) => {
        const next = afterLabel(labelRegex, 2);
        return next.length > 0 ? next[0] : "";
      };

      const vpnProxyStatus = pickStatus(/^VPN o proxy$/i);
      const dnsLeakStatus = pickStatus(/^Fuga de DNS$/i);
      const webrtcStatus = pickStatus(/^Fuga de WebRTC$/i);
      const blacklistStatus = pickStatus(/^Listas negras$/i);
      const tzMatchStatus = pickStatus(/^Zona horaria frente a IP$/i);

      const bitsMatch = rawText.match(/~?\s*(\d{1,3}\s*bits)/i);
      const fpBits = bitsMatch ? `~${bitsMatch[1].replace(/^~\s*/, "")}` : "";
      const fpSummary = lines.find((l) => /(Firefox|Chrome|Safari)\s+\d+\s+en\s+Android/i.test(l)) || "";

      return {
        overallScore,
        overallLabel,
        ipScore: ipRep.score,
        ipLabel: ipRep.label,
        browserScore: brRep.score,
        browserLabel: brRep.label,
        issuesSummary,
        ip: ipv4,
        ipv6: ipv6Line,
        location,
        isp,
        connectionType,
        deviceClock: devLines.find((l) => /\d{1,2}:\d{2}:\d{2}/.test(l)) || devLines[0] || "",
        deviceTimezone: devTzMatch ? devTzMatch[1] : "",
        ipClock: ipClockLines.find((l) => /\d{1,2}:\d{2}:\d{2}/.test(l)) || ipClockLines[0] || "",
        ipTimezone: ipTzMatch ? ipTzMatch[1] : "",
        tzDifferenceLabel: tzDiffMatch ? tzDiffMatch[1] : "",
        vpnProxyStatus,
        dnsLeakStatus,
        webrtcStatus,
        blacklistStatus,
        tzMatchStatus,
        fingerprintBits: fpBits,
        fingerprintSummary: fpSummary,
        rawUrl: window.location ? window.location.href : ""
      };
    } catch (e) {
      return null;
    }
  }

  function startCheckMyIpPolling() {
    if (window.__vaultTabCheckMyIpPolling) return;
    window.__vaultTabCheckMyIpPolling = true;
    const isTop = (() => {
      try { return window.top === window; } catch (e) { return true; }
    })();
    if (!isTop) return;
    const host = (window.location && window.location.hostname ? window.location.hostname : "").toLowerCase();
    if (!host.endsWith("checkmyip.com")) return;

    let attempts = 0;
    const maxAttempts = 40;
    let sentFinal = false;

    const sendResult = (data) => {
      if (sentFinal) return;
      sentFinal = true;
      try {
        browser.runtime.sendNativeMessage("proxy_router_session", {
          type: "checkMyIpResult",
          isFinal: true,
          data: data || {}
        }).catch(() => {});
      } catch (e) {}
    };

    const tick = () => {
      if (sentFinal) return;
      attempts++;
      const data = extractCheckMyIpSnapshot();
      const hasScore = data && data.overallScore !== null;
      const hasPrivacy = data && (data.blacklistStatus || data.dnsLeakStatus || data.vpnProxyStatus);
      const pendingWords = /comprobando|analizando|calculando|ejecutando|checking|loading|\.\.\.|…/i;
      const privacyPending = pendingWords.test((data?.blacklistStatus || "") + " " + (data?.dnsLeakStatus || "") + " " + (data?.vpnProxyStatus || ""));
      const isComplete = !!(hasScore && hasPrivacy && !privacyPending);

      if (isComplete) {
        sendResult(data);
        return;
      }

      if (attempts >= maxAttempts) {
        sendResult(data);
        return;
      }

      setTimeout(tick, 600);
    };

    const begin = () => setTimeout(tick, 1200);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", begin, { once: true });
      setTimeout(begin, 3000);
    } else {
      begin();
    }
  }

  const probeOnce = (retriesLeft) => {
    try {
      browser.runtime
        .sendNativeMessage("proxy_router_session", {
          type: "probe",
          href: window.location ? window.location.href : ""
        })
        .then((response) => {
          if (response && response.spoof) {
            pushConfigUpdate(response.spoof);
          }
          if (response && response.isCheckMyIpProbe) {
            startCheckMyIpPolling();
          }
          if (response && response.contextId) {
            return browser.runtime.sendMessage({
              type: "bindTab",
              contextId: response.contextId
            });
          }
        })
        .catch(() => {
          if (retriesLeft > 0) {
            setTimeout(() => probeOnce(retriesLeft - 1), 350);
          }
        });
    } catch (e) {
      if (retriesLeft > 0) {
        setTimeout(() => probeOnce(retriesLeft - 1), 350);
      }
    }
  };
  probeOnce(2);
})();
