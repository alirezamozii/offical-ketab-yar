'use strict';
(() => {
  var Fe = Object.defineProperty;
  var Be = (e, t, s) =>
    t in e ? Fe(e, t, { enumerable: !0, configurable: !0, writable: !0, value: s }) : (e[t] = s);
  var c = (e, t, s) => Be(e, typeof t != 'symbol' ? t + '' : t, s);
  var y = {
      googleAnalytics: 'googleAnalytics',
      precache: 'precache-v2',
      prefix: 'serwist',
      runtime: 'runtime',
      suffix: typeof registration < 'u' ? registration.scope : '',
    },
    F = (e) => [y.prefix, e, y.suffix].filter((t) => t && t.length > 0).join('-'),
    Me = (e) => {
      for (let t of Object.keys(y)) e(t);
    },
    E = {
      updateDetails: (e) => {
        Me((t) => {
          let s = e[t];
          typeof s == 'string' && (y[t] = s);
        });
      },
      getGoogleAnalyticsName: (e) => e || F(y.googleAnalytics),
      getPrecacheName: (e) => e || F(y.precache),
      getPrefix: () => y.prefix,
      getRuntimeName: (e) => e || F(y.runtime),
      getSuffix: () => y.suffix,
    },
    D;
  function te() {
    if (D === void 0) {
      let e = new Response('');
      if ('body' in e)
        try {
          new Response(e.body), (D = !0);
        } catch {
          D = !1;
        }
      D = !1;
    }
    return D;
  }
  var We = (e, ...t) => {
    let s = e;
    return (t.length > 0 && (s += ` :: ${JSON.stringify(t)}`), s);
  };
  var Ke = We,
    h = class extends Error {
      constructor(t, s) {
        let r = Ke(t, s);
        super(r);
        c(this, 'details');
        (this.name = t), (this.details = s);
      }
    };
  var se = (e) =>
    new URL(String(e), location.href).href.replace(new RegExp(`^${location.origin}`), '');
  function S(e) {
    return new Promise((t) => setTimeout(t, e));
  }
  var B = new Set();
  function ee(e, t) {
    let s = new URL(e);
    for (let r of t) s.searchParams.delete(r);
    return s.href;
  }
  async function re(e, t, s, r) {
    let a = ee(t.url, s);
    if (t.url === a) return e.match(t, r);
    let n = { ...r, ignoreSearch: !0 },
      o = await e.keys(t, n);
    for (let i of o) if (a === ee(i.url, s)) return e.match(i, r);
  }
  var ae = class {
      constructor() {
        c(this, 'promise');
        c(this, 'resolve');
        c(this, 'reject');
        this.promise = new Promise((e, t) => {
          (this.resolve = e), (this.reject = t);
        });
      }
    },
    ne = async () => {
      for (let e of B) await e();
    },
    He = '-precache-',
    Ge = async (e, t = He) => {
      let s = (await self.caches.keys()).filter(
        (r) => r.includes(t) && r.includes(self.registration.scope) && r !== e,
      );
      return (await Promise.all(s.map((r) => self.caches.delete(r))), s);
    },
    oe = (e) => {
      self.addEventListener('activate', (t) => {
        t.waitUntil(Ge(E.getPrecacheName(e)).then((s) => {}));
      });
    },
    ie = () => {
      self.addEventListener('activate', () => self.clients.claim());
    },
    M = (e, t) => {
      let s = t();
      return (e.waitUntil(s), s);
    };
  var H = (e, t) => t.some((s) => e instanceof s),
    ce,
    le;
  function je() {
    return ce || (ce = [IDBDatabase, IDBObjectStore, IDBIndex, IDBCursor, IDBTransaction]);
  }
  function ze() {
    return (
      le ||
      (le = [
        IDBCursor.prototype.advance,
        IDBCursor.prototype.continue,
        IDBCursor.prototype.continuePrimaryKey,
      ])
    );
  }
  var G = new WeakMap(),
    W = new WeakMap(),
    C = new WeakMap();
  function Qe(e) {
    let t = new Promise((s, r) => {
      let a = () => {
          e.removeEventListener('success', n), e.removeEventListener('error', o);
        },
        n = () => {
          s(b(e.result)), a();
        },
        o = () => {
          r(e.error), a();
        };
      e.addEventListener('success', n), e.addEventListener('error', o);
    });
    return (C.set(t, e), t);
  }
  function Je(e) {
    if (G.has(e)) return;
    let t = new Promise((s, r) => {
      let a = () => {
          e.removeEventListener('complete', n),
            e.removeEventListener('error', o),
            e.removeEventListener('abort', o);
        },
        n = () => {
          s(), a();
        },
        o = () => {
          r(e.error || new DOMException('AbortError', 'AbortError')), a();
        };
      e.addEventListener('complete', n),
        e.addEventListener('error', o),
        e.addEventListener('abort', o);
    });
    G.set(e, t);
  }
  var j = {
    get(e, t, s) {
      if (e instanceof IDBTransaction) {
        if (t === 'done') return G.get(e);
        if (t === 'store')
          return s.objectStoreNames[1] ? void 0 : s.objectStore(s.objectStoreNames[0]);
      }
      return b(e[t]);
    },
    set(e, t, s) {
      return ((e[t] = s), !0);
    },
    has(e, t) {
      return e instanceof IDBTransaction && (t === 'done' || t === 'store') ? !0 : t in e;
    },
  };
  function pe(e) {
    j = e(j);
  }
  function Ye(e) {
    return ze().includes(e)
      ? function (...t) {
          return (e.apply(z(this), t), b(this.request));
        }
      : function (...t) {
          return b(e.apply(z(this), t));
        };
  }
  function Xe(e) {
    return typeof e == 'function'
      ? Ye(e)
      : (e instanceof IDBTransaction && Je(e), H(e, je()) ? new Proxy(e, j) : e);
  }
  function b(e) {
    if (e instanceof IDBRequest) return Qe(e);
    if (W.has(e)) return W.get(e);
    let t = Xe(e);
    return (t !== e && (W.set(e, t), C.set(t, e)), t);
  }
  var z = (e) => C.get(e);
  function A(e, t, { blocked: s, upgrade: r, blocking: a, terminated: n } = {}) {
    let o = indexedDB.open(e, t),
      i = b(o);
    return (
      r &&
        o.addEventListener('upgradeneeded', (l) => {
          r(b(o.result), l.oldVersion, l.newVersion, b(o.transaction), l);
        }),
      s && o.addEventListener('blocked', (l) => s(l.oldVersion, l.newVersion, l)),
      i
        .then((l) => {
          n && l.addEventListener('close', () => n()),
            a && l.addEventListener('versionchange', (u) => a(u.oldVersion, u.newVersion, u));
        })
        .catch(() => {}),
      i
    );
  }
  function ge(e, { blocked: t } = {}) {
    let s = indexedDB.deleteDatabase(e);
    return (t && s.addEventListener('blocked', (r) => t(r.oldVersion, r)), b(s).then(() => {}));
  }
  var Ze = ['get', 'getKey', 'getAll', 'getAllKeys', 'count'],
    et = ['put', 'add', 'delete', 'clear'],
    K = new Map();
  function ue(e, t) {
    if (!(e instanceof IDBDatabase && !(t in e) && typeof t == 'string')) return;
    if (K.get(t)) return K.get(t);
    let s = t.replace(/FromIndex$/, ''),
      r = t !== s,
      a = et.includes(s);
    if (!(s in (r ? IDBIndex : IDBObjectStore).prototype) || !(a || Ze.includes(s))) return;
    let n = async function (o, ...i) {
      let l = this.transaction(o, a ? 'readwrite' : 'readonly'),
        u = l.store;
      return (r && (u = u.index(i.shift())), (await Promise.all([u[s](...i), a && l.done]))[0]);
    };
    return (K.set(t, n), n);
  }
  pe((e) => ({
    ...e,
    get: (t, s, r) => ue(t, s) || e.get(t, s, r),
    has: (t, s) => !!ue(t, s) || e.has(t, s),
  }));
  var tt = ['continue', 'continuePrimaryKey', 'advance'],
    he = {},
    Q = new WeakMap(),
    fe = new WeakMap(),
    st = {
      get(e, t) {
        if (!tt.includes(t)) return e[t];
        let s = he[t];
        return (
          s ||
            (s = he[t] =
              function (...r) {
                Q.set(this, fe.get(this)[t](...r));
              }),
          s
        );
      },
    };
  async function* rt(...e) {
    let t = this;
    if ((t instanceof IDBCursor || (t = await t.openCursor(...e)), !t)) return;
    t = t;
    let s = new Proxy(t, st);
    for (fe.set(s, t), C.set(s, z(t)); t; )
      yield s, (t = await (Q.get(s) || t.continue())), Q.delete(s);
  }
  function de(e, t) {
    return (
      (t === Symbol.asyncIterator && H(e, [IDBIndex, IDBObjectStore, IDBCursor])) ||
      (t === 'iterate' && H(e, [IDBIndex, IDBObjectStore]))
    );
  }
  pe((e) => ({
    ...e,
    get(t, s, r) {
      return de(t, s) ? rt : e.get(t, s, r);
    },
    has(t, s) {
      return de(t, s) || e.has(t, s);
    },
  }));
  var Ee = async (e, t) => {
      let s = null;
      if ((e.url && (s = new URL(e.url).origin), s !== self.location.origin))
        throw new h('cross-origin-copy-response', { origin: s });
      let r = e.clone(),
        a = { headers: new Headers(r.headers), status: r.status, statusText: r.statusText },
        n = t ? t(a) : a,
        o = te() ? r.body : await r.blob();
      return new Response(o, n);
    },
    Ne = () => {
      self.__WB_DISABLE_DEV_LOGS = !0;
    },
    me = 3,
    at = 'serwist-background-sync',
    N = 'requests',
    T = 'queueName',
    nt = class {
      constructor() {
        c(this, '_db', null);
      }
      async addEntry(e) {
        let t = (await this.getDb()).transaction(N, 'readwrite', { durability: 'relaxed' });
        await t.store.add(e), await t.done;
      }
      async getFirstEntryId() {
        return (await (await this.getDb()).transaction(N).store.openCursor())?.value.id;
      }
      async getAllEntriesByQueueName(e) {
        let t = await (await this.getDb()).getAllFromIndex(N, T, IDBKeyRange.only(e));
        return t || [];
      }
      async getEntryCountByQueueName(e) {
        return (await this.getDb()).countFromIndex(N, T, IDBKeyRange.only(e));
      }
      async deleteEntry(e) {
        await (await this.getDb()).delete(N, e);
      }
      async getFirstEntryByQueueName(e) {
        return await this.getEndEntryFromIndex(IDBKeyRange.only(e), 'next');
      }
      async getLastEntryByQueueName(e) {
        return await this.getEndEntryFromIndex(IDBKeyRange.only(e), 'prev');
      }
      async getEndEntryFromIndex(e, t) {
        return (await (await this.getDb()).transaction(N).store.index(T).openCursor(e, t))?.value;
      }
      async getDb() {
        return (this._db || (this._db = await A(at, me, { upgrade: this._upgradeDb })), this._db);
      }
      _upgradeDb(e, t) {
        t > 0 && t < me && e.objectStoreNames.contains(N) && e.deleteObjectStore(N),
          e
            .createObjectStore(N, { autoIncrement: !0, keyPath: 'id' })
            .createIndex(T, T, { unique: !1 });
      }
    },
    k = class {
      constructor(e) {
        c(this, '_queueName');
        c(this, '_queueDb');
        (this._queueName = e), (this._queueDb = new nt());
      }
      async pushEntry(e) {
        delete e.id, (e.queueName = this._queueName), await this._queueDb.addEntry(e);
      }
      async unshiftEntry(e) {
        let t = await this._queueDb.getFirstEntryId();
        t ? (e.id = t - 1) : delete e.id,
          (e.queueName = this._queueName),
          await this._queueDb.addEntry(e);
      }
      async popEntry() {
        return this._removeEntry(await this._queueDb.getLastEntryByQueueName(this._queueName));
      }
      async shiftEntry() {
        return this._removeEntry(await this._queueDb.getFirstEntryByQueueName(this._queueName));
      }
      async getAll() {
        return await this._queueDb.getAllEntriesByQueueName(this._queueName);
      }
      async size() {
        return await this._queueDb.getEntryCountByQueueName(this._queueName);
      }
      async deleteEntry(e) {
        await this._queueDb.deleteEntry(e);
      }
      async _removeEntry(e) {
        return (e && (await this.deleteEntry(e.id)), e);
      }
    },
    ot = [
      'method',
      'referrer',
      'referrerPolicy',
      'mode',
      'credentials',
      'cache',
      'redirect',
      'integrity',
      'keepalive',
    ],
    X = class Y {
      constructor(t) {
        c(this, '_requestData');
        t.mode === 'navigate' && (t.mode = 'same-origin'), (this._requestData = t);
      }
      static async fromRequest(t) {
        let s = { url: t.url, headers: {} };
        t.method !== 'GET' && (s.body = await t.clone().arrayBuffer()),
          t.headers.forEach((r, a) => {
            s.headers[a] = r;
          });
        for (let r of ot) t[r] !== void 0 && (s[r] = t[r]);
        return new Y(s);
      }
      toObject() {
        let t = Object.assign({}, this._requestData);
        return (
          (t.headers = Object.assign({}, this._requestData.headers)),
          t.body && (t.body = t.body.slice(0)),
          t
        );
      }
      toRequest() {
        return new Request(this._requestData.url, this._requestData);
      }
      clone() {
        return new Y(this.toObject());
      }
    },
    we = 'serwist-background-sync',
    it = 10080,
    J = new Set(),
    ye = (e) => {
      let t = { request: new X(e.requestData).toRequest(), timestamp: e.timestamp };
      return (e.metadata && (t.metadata = e.metadata), t);
    },
    _e = class {
      constructor(e, { forceSyncFallback: t, onSync: s, maxRetentionTime: r } = {}) {
        c(this, '_name');
        c(this, '_onSync');
        c(this, '_maxRetentionTime');
        c(this, '_queueStore');
        c(this, '_forceSyncFallback');
        c(this, '_syncInProgress', !1);
        c(this, '_requestsAddedDuringSync', !1);
        if (J.has(e)) throw new h('duplicate-queue-name', { name: e });
        J.add(e),
          (this._name = e),
          (this._onSync = s || this.replayRequests),
          (this._maxRetentionTime = r || it),
          (this._forceSyncFallback = !!t),
          (this._queueStore = new k(this._name)),
          this._addSyncListener();
      }
      get name() {
        return this._name;
      }
      async pushRequest(e) {
        await this._addRequest(e, 'push');
      }
      async unshiftRequest(e) {
        await this._addRequest(e, 'unshift');
      }
      async popRequest() {
        return this._removeRequest('pop');
      }
      async shiftRequest() {
        return this._removeRequest('shift');
      }
      async getAll() {
        let e = await this._queueStore.getAll(),
          t = Date.now(),
          s = [];
        for (let r of e) {
          let a = this._maxRetentionTime * 60 * 1e3;
          t - r.timestamp > a ? await this._queueStore.deleteEntry(r.id) : s.push(ye(r));
        }
        return s;
      }
      async size() {
        return await this._queueStore.size();
      }
      async _addRequest({ request: e, metadata: t, timestamp: s = Date.now() }, r) {
        let a = { requestData: (await X.fromRequest(e.clone())).toObject(), timestamp: s };
        switch ((t && (a.metadata = t), r)) {
          case 'push':
            await this._queueStore.pushEntry(a);
            break;
          case 'unshift':
            await this._queueStore.unshiftEntry(a);
        }
        this._syncInProgress ? (this._requestsAddedDuringSync = !0) : await this.registerSync();
      }
      async _removeRequest(e) {
        let t = Date.now(),
          s;
        switch (e) {
          case 'pop':
            s = await this._queueStore.popEntry();
            break;
          case 'shift':
            s = await this._queueStore.shiftEntry();
        }
        if (s) {
          let r = this._maxRetentionTime * 60 * 1e3;
          return t - s.timestamp > r ? this._removeRequest(e) : ye(s);
        }
      }
      async replayRequests() {
        let e;
        for (; (e = await this.shiftRequest()); )
          try {
            await fetch(e.request.clone());
          } catch {
            throw (
              await this.unshiftRequest(e), new h('queue-replay-failed', { name: this._name })
            );
          }
      }
      async registerSync() {
        if ('sync' in self.registration && !this._forceSyncFallback)
          try {
            await self.registration.sync.register(`${we}:${this._name}`);
          } catch {}
      }
      _addSyncListener() {
        'sync' in self.registration && !this._forceSyncFallback
          ? self.addEventListener('sync', (e) => {
              if (e.tag === `${we}:${this._name}`) {
                let t = async () => {
                  this._syncInProgress = !0;
                  let s;
                  try {
                    await this._onSync({ queue: this });
                  } catch (r) {
                    if (r instanceof Error) throw ((s = r), s);
                  } finally {
                    this._requestsAddedDuringSync &&
                      !(s && !e.lastChance) &&
                      (await this.registerSync()),
                      (this._syncInProgress = !1),
                      (this._requestsAddedDuringSync = !1);
                  }
                };
                e.waitUntil(t());
              }
            })
          : this._onSync({ queue: this });
      }
      static get _queueNames() {
        return J;
      }
    },
    Re = class {
      constructor(e, t) {
        c(this, '_queue');
        this._queue = new _e(e, t);
      }
      async fetchDidFail({ request: e }) {
        await this._queue.pushRequest({ request: e });
      }
    },
    Z = {
      cacheWillUpdate: async ({ response: e }) => (e.status === 200 || e.status === 0 ? e : null),
    };
  function O(e) {
    return typeof e == 'string' ? new Request(e) : e;
  }
  var be = class {
      constructor(e, t) {
        c(this, 'event');
        c(this, 'request');
        c(this, 'url');
        c(this, 'params');
        c(this, '_cacheKeys', {});
        c(this, '_strategy');
        c(this, '_handlerDeferred');
        c(this, '_extendLifetimePromises');
        c(this, '_plugins');
        c(this, '_pluginStateMap');
        (this.event = t.event),
          (this.request = t.request),
          t.url && ((this.url = t.url), (this.params = t.params)),
          (this._strategy = e),
          (this._handlerDeferred = new ae()),
          (this._extendLifetimePromises = []),
          (this._plugins = [...e.plugins]),
          (this._pluginStateMap = new Map());
        for (let s of this._plugins) this._pluginStateMap.set(s, {});
        this.event.waitUntil(this._handlerDeferred.promise);
      }
      async fetch(e) {
        let { event: t } = this,
          s = O(e),
          r = await this.getPreloadResponse();
        if (r) return r;
        let a = this.hasCallback('fetchDidFail') ? s.clone() : null;
        try {
          for (let o of this.iterateCallbacks('requestWillFetch'))
            s = await o({ request: s.clone(), event: t });
        } catch (o) {
          if (o instanceof Error)
            throw new h('plugin-error-request-will-fetch', { thrownErrorMessage: o.message });
        }
        let n = s.clone();
        try {
          let o;
          o = await fetch(s, s.mode === 'navigate' ? void 0 : this._strategy.fetchOptions);
          for (let i of this.iterateCallbacks('fetchDidSucceed'))
            o = await i({ event: t, request: n, response: o });
          return o;
        } catch (o) {
          throw (
            a &&
              (await this.runCallbacks('fetchDidFail', {
                error: o,
                event: t,
                originalRequest: a.clone(),
                request: n.clone(),
              })),
            o
          );
        }
      }
      async fetchAndCachePut(e) {
        let t = await this.fetch(e),
          s = t.clone();
        return (this.waitUntil(this.cachePut(e, s)), t);
      }
      async cacheMatch(e) {
        let t = O(e),
          s,
          { cacheName: r, matchOptions: a } = this._strategy,
          n = await this.getCacheKey(t, 'read'),
          o = { ...a, cacheName: r };
        s = await caches.match(n, o);
        for (let i of this.iterateCallbacks('cachedResponseWillBeUsed'))
          s =
            (await i({
              cacheName: r,
              matchOptions: a,
              cachedResponse: s,
              request: n,
              event: this.event,
            })) || void 0;
        return s;
      }
      async cachePut(e, t) {
        let s = O(e);
        await S(0);
        let r = await this.getCacheKey(s, 'write');
        if (!t) throw new h('cache-put-with-no-response', { url: se(r.url) });
        let a = await this._ensureResponseSafeToCache(t);
        if (!a) return !1;
        let { cacheName: n, matchOptions: o } = this._strategy,
          i = await self.caches.open(n),
          l = this.hasCallback('cacheDidUpdate'),
          u = l ? await re(i, r.clone(), ['__WB_REVISION__'], o) : null;
        try {
          await i.put(r, l ? a.clone() : a);
        } catch (d) {
          if (d instanceof Error) throw (d.name === 'QuotaExceededError' && (await ne()), d);
        }
        for (let d of this.iterateCallbacks('cacheDidUpdate'))
          await d({
            cacheName: n,
            oldResponse: u,
            newResponse: a.clone(),
            request: r,
            event: this.event,
          });
        return !0;
      }
      async getCacheKey(e, t) {
        let s = `${e.url} | ${t}`;
        if (!this._cacheKeys[s]) {
          let r = e;
          for (let a of this.iterateCallbacks('cacheKeyWillBeUsed'))
            r = O(await a({ mode: t, request: r, event: this.event, params: this.params }));
          this._cacheKeys[s] = r;
        }
        return this._cacheKeys[s];
      }
      hasCallback(e) {
        for (let t of this._strategy.plugins) if (e in t) return !0;
        return !1;
      }
      async runCallbacks(e, t) {
        for (let s of this.iterateCallbacks(e)) await s(t);
      }
      *iterateCallbacks(e) {
        for (let t of this._strategy.plugins)
          if (typeof t[e] == 'function') {
            let s = this._pluginStateMap.get(t);
            yield (a) => {
              let n = { ...a, state: s };
              return t[e](n);
            };
          }
      }
      waitUntil(e) {
        return (this._extendLifetimePromises.push(e), e);
      }
      async doneWaiting() {
        let e;
        for (; (e = this._extendLifetimePromises.shift()); ) await e;
      }
      destroy() {
        this._handlerDeferred.resolve(null);
      }
      async getPreloadResponse() {
        if (
          this.event instanceof FetchEvent &&
          this.event.request.mode === 'navigate' &&
          'preloadResponse' in this.event
        )
          try {
            let e = await this.event.preloadResponse;
            if (e) return e;
          } catch {
            return;
          }
      }
      async _ensureResponseSafeToCache(e) {
        let t = e,
          s = !1;
        for (let r of this.iterateCallbacks('cacheWillUpdate'))
          if (
            ((t = (await r({ request: this.request, response: t, event: this.event })) || void 0),
            (s = !0),
            !t)
          )
            break;
        return (s || (t && t.status !== 200 && (t = void 0)), t);
      }
    },
    x = class {
      constructor(e = {}) {
        c(this, 'cacheName');
        c(this, 'plugins');
        c(this, 'fetchOptions');
        c(this, 'matchOptions');
        (this.cacheName = E.getRuntimeName(e.cacheName)),
          (this.plugins = e.plugins || []),
          (this.fetchOptions = e.fetchOptions),
          (this.matchOptions = e.matchOptions);
      }
      handle(e) {
        let [t] = this.handleAll(e);
        return t;
      }
      handleAll(e) {
        e instanceof FetchEvent && (e = { event: e, request: e.request });
        let t = e.event,
          s = typeof e.request == 'string' ? new Request(e.request) : e.request,
          r = new be(
            this,
            e.url
              ? { event: t, request: s, url: e.url, params: e.params }
              : { event: t, request: s },
          ),
          a = this._getResponse(r, s, t);
        return [a, this._awaitComplete(a, r, s, t)];
      }
      async _getResponse(e, t, s) {
        await e.runCallbacks('handlerWillStart', { event: s, request: t });
        let r;
        try {
          if (((r = await this._handle(t, e)), r === void 0 || r.type === 'error'))
            throw new h('no-response', { url: t.url });
        } catch (a) {
          if (a instanceof Error) {
            for (let n of e.iterateCallbacks('handlerDidError'))
              if (((r = await n({ error: a, event: s, request: t })), r !== void 0)) break;
          }
          if (!r) throw a;
        }
        for (let a of e.iterateCallbacks('handlerWillRespond'))
          r = await a({ event: s, request: t, response: r });
        return r;
      }
      async _awaitComplete(e, t, s, r) {
        let a, n;
        try {
          a = await e;
        } catch {}
        try {
          await t.runCallbacks('handlerDidRespond', { event: r, request: s, response: a }),
            await t.doneWaiting();
        } catch (o) {
          o instanceof Error && (n = o);
        }
        if (
          (await t.runCallbacks('handlerDidComplete', {
            event: r,
            request: s,
            response: a,
            error: n,
          }),
          t.destroy(),
          n)
        )
          throw n;
      }
    };
  var _ = class extends x {
      constructor(t = {}) {
        super(t);
        c(this, '_networkTimeoutSeconds');
        this.plugins.some((s) => 'cacheWillUpdate' in s) || this.plugins.unshift(Z),
          (this._networkTimeoutSeconds = t.networkTimeoutSeconds || 0);
      }
      async _handle(t, s) {
        let r = [],
          a = [],
          n;
        if (this._networkTimeoutSeconds) {
          let { id: l, promise: u } = this._getTimeoutPromise({ request: t, logs: r, handler: s });
          (n = l), a.push(u);
        }
        let o = this._getNetworkPromise({ timeoutId: n, request: t, logs: r, handler: s });
        a.push(o);
        let i = await s.waitUntil(
          (async () => (await s.waitUntil(Promise.race(a))) || (await o))(),
        );
        if (!i) throw new h('no-response', { url: t.url });
        return i;
      }
      _getTimeoutPromise({ request: t, logs: s, handler: r }) {
        let a;
        return {
          promise: new Promise((n) => {
            a = setTimeout(async () => {
              n(await r.cacheMatch(t));
            }, this._networkTimeoutSeconds * 1e3);
          }),
          id: a,
        };
      }
      async _getNetworkPromise({ timeoutId: t, request: s, logs: r, handler: a }) {
        let n, o;
        try {
          o = await a.fetchAndCachePut(s);
        } catch (i) {
          i instanceof Error && (n = i);
        }
        return (t && clearTimeout(t), (n || !o) && (o = await a.cacheMatch(s)), o);
      }
    },
    ve = class extends x {
      constructor(t = {}) {
        super(t);
        c(this, '_networkTimeoutSeconds');
        this._networkTimeoutSeconds = t.networkTimeoutSeconds || 0;
      }
      async _handle(t, s) {
        let r, a;
        try {
          let n = [s.fetch(t)];
          if (this._networkTimeoutSeconds) {
            let o = S(this._networkTimeoutSeconds * 1e3);
            n.push(o);
          }
          if (((a = await Promise.race(n)), !a))
            throw new Error(
              `Timed out the network response after ${this._networkTimeoutSeconds} seconds.`,
            );
        } catch (n) {
          n instanceof Error && (r = n);
        }
        if (!a) throw new h('no-response', { url: t.url, error: r });
        return a;
      }
    };
  var q = (e) => (e && typeof e == 'object' ? e : { handle: e }),
    p = class {
      constructor(e, t, s = 'GET') {
        c(this, 'handler');
        c(this, 'match');
        c(this, 'method');
        c(this, 'catchHandler');
        (this.handler = q(t)), (this.match = e), (this.method = s);
      }
      setCatchHandler(e) {
        this.catchHandler = q(e);
      }
    },
    g,
    xe =
      ((g = class extends x {
        constructor(s = {}) {
          s.cacheName = E.getPrecacheName(s.cacheName);
          super(s);
          c(this, '_fallbackToNetwork');
          (this._fallbackToNetwork = s.fallbackToNetwork !== !1),
            this.plugins.push(g.copyRedirectedCacheableResponsesPlugin);
        }
        async _handle(s, r) {
          let a = await r.getPreloadResponse();
          if (a) return a;
          let n = await r.cacheMatch(s);
          return (
            n ||
            (r.event && r.event.type === 'install'
              ? await this._handleInstall(s, r)
              : await this._handleFetch(s, r))
          );
        }
        async _handleFetch(s, r) {
          let a,
            n = r.params || {};
          if (this._fallbackToNetwork) {
            let o = n.integrity,
              i = s.integrity,
              l = !i || i === o;
            if (
              ((a = await r.fetch(
                new Request(s, { integrity: s.mode !== 'no-cors' ? i || o : void 0 }),
              )),
              o && l && s.mode !== 'no-cors')
            ) {
              this._useDefaultCacheabilityPluginIfNeeded();
              let u = await r.cachePut(s, a.clone());
            }
          } else throw new h('missing-precache-entry', { cacheName: this.cacheName, url: s.url });
          return a;
        }
        async _handleInstall(s, r) {
          this._useDefaultCacheabilityPluginIfNeeded();
          let a = await r.fetch(s);
          if (!(await r.cachePut(s, a.clone())))
            throw new h('bad-precaching-response', { url: s.url, status: a.status });
          return a;
        }
        _useDefaultCacheabilityPluginIfNeeded() {
          let s = null,
            r = 0;
          for (let [a, n] of this.plugins.entries())
            n !== g.copyRedirectedCacheableResponsesPlugin &&
              (n === g.defaultPrecacheCacheabilityPlugin && (s = a), n.cacheWillUpdate && r++);
          r === 0
            ? this.plugins.push(g.defaultPrecacheCacheabilityPlugin)
            : r > 1 && s !== null && this.plugins.splice(s, 1);
        }
      }),
      c(g, 'defaultPrecacheCacheabilityPlugin', {
        async cacheWillUpdate({ response: s }) {
          return !s || s.status >= 400 ? null : s;
        },
      }),
      c(g, 'copyRedirectedCacheableResponsesPlugin', {
        async cacheWillUpdate({ response: s }) {
          return s.redirected ? await Ee(s) : s;
        },
      }),
      g),
    De = class extends p {
      constructor(t, { allowlist: s = [/./], denylist: r = [] } = {}) {
        super((a) => this._match(a), t);
        c(this, '_allowlist');
        c(this, '_denylist');
        (this._allowlist = s), (this._denylist = r);
      }
      _match({ url: t, request: s }) {
        if (s && s.mode !== 'navigate') return !1;
        let r = t.pathname + t.search;
        for (let a of this._denylist) if (a.test(r)) return !1;
        return !!this._allowlist.some((a) => a.test(r));
      }
    },
    Se = () => !!self.registration?.navigationPreload,
    Te = (e) => {
      Se() &&
        self.addEventListener('activate', (t) => {
          t.waitUntil(
            self.registration.navigationPreload.enable().then(() => {
              e && self.registration.navigationPreload.setHeaderValue(e);
            }),
          );
        });
    };
  var ct = (e, t = []) => {
    for (let s of [...e.searchParams.keys()]) t.some((r) => r.test(s)) && e.searchParams.delete(s);
    return e;
  };
  function* qe(
    e,
    {
      directoryIndex: t = 'index.html',
      ignoreURLParametersMatching: s = [/^utm_/, /^fbclid$/],
      cleanURLs: r = !0,
      urlManipulation: a,
    } = {},
  ) {
    let n = new URL(e, location.href);
    (n.hash = ''), yield n.href;
    let o = ct(n, s);
    if ((yield o.href, t && o.pathname.endsWith('/'))) {
      let i = new URL(o.href);
      (i.pathname += t), yield i.href;
    }
    if (r) {
      let i = new URL(o.href);
      (i.pathname += '.html'), yield i.href;
    }
    if (a) {
      let i = a({ url: n });
      for (let l of i) yield l.href;
    }
  }
  var Ce = class extends p {
      constructor(e, t, s) {
        let r = ({ url: a }) => {
          let n = e.exec(a.href);
          if (n && !(a.origin !== location.origin && n.index !== 0)) return n.slice(1);
        };
        super(r, t, s);
      }
    },
    Ae = (e) => {
      E.updateDetails(e);
    },
    lt = '__WB_REVISION__',
    Oe = (e) => {
      if (!e) throw new h('add-to-cache-list-unexpected-type', { entry: e });
      if (typeof e == 'string') {
        let n = new URL(e, location.href);
        return { cacheKey: n.href, url: n.href };
      }
      let { revision: t, url: s } = e;
      if (!s) throw new h('add-to-cache-list-unexpected-type', { entry: e });
      if (!t) {
        let n = new URL(s, location.href);
        return { cacheKey: n.href, url: n.href };
      }
      let r = new URL(s, location.href),
        a = new URL(s, location.href);
      return (r.searchParams.set(lt, t), { cacheKey: r.href, url: a.href });
    },
    ke = class {
      constructor() {
        c(this, 'updatedURLs', []);
        c(this, 'notUpdatedURLs', []);
        c(this, 'handlerWillStart', async ({ request: e, state: t }) => {
          t && (t.originalRequest = e);
        });
        c(this, 'cachedResponseWillBeUsed', async ({ event: e, state: t, cachedResponse: s }) => {
          if (e.type === 'install' && t?.originalRequest && t.originalRequest instanceof Request) {
            let r = t.originalRequest.url;
            s ? this.notUpdatedURLs.push(r) : this.updatedURLs.push(r);
          }
          return s;
        });
      }
    },
    Ue = (e, t, s) => {
      if (typeof e == 'string') {
        let r = new URL(e, location.href),
          a = ({ url: n }) => n.href === r.href;
        return new p(a, t, s);
      }
      if (e instanceof RegExp) return new Ce(e, t, s);
      if (typeof e == 'function') return new p(e, t, s);
      if (e instanceof p) return e;
      throw new h('unsupported-route-type', {
        moduleName: 'serwist',
        funcName: 'parseRoute',
        paramName: 'capture',
      });
    };
  var Pe = async (e, t, s) => {
    let r = t.map((o, i) => ({ index: i, item: o })),
      a = async () => {
        let o = [];
        for (;;) {
          let i = r.pop();
          if (!i) return o;
          let l = await s(i.item);
          o.push({ result: l, index: i.index });
        }
      },
      n = new Array(r.length);
    for (let o of await Promise.all(Array.from({ length: e }, a)))
      for (let i of o) n[i.index] = i.result;
    return n;
  };
  var Ts = typeof navigator < 'u' && /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  var ut = 'serwist-expiration',
    U = 'cache-entries',
    Ie = (e) => {
      let t = new URL(e, location.href);
      return ((t.hash = ''), t.href);
    },
    ht = class {
      constructor(e) {
        c(this, '_cacheName');
        c(this, '_db', null);
        this._cacheName = e;
      }
      _getId(e) {
        return `${this._cacheName}|${Ie(e)}`;
      }
      _upgradeDb(e) {
        let t = e.createObjectStore(U, { keyPath: 'id' });
        t.createIndex('cacheName', 'cacheName', { unique: !1 }),
          t.createIndex('timestamp', 'timestamp', { unique: !1 });
      }
      _upgradeDbAndDeleteOldDbs(e) {
        this._upgradeDb(e), this._cacheName && ge(this._cacheName);
      }
      async setTimestamp(e, t) {
        e = Ie(e);
        let s = { id: this._getId(e), cacheName: this._cacheName, url: e, timestamp: t },
          r = (await this.getDb()).transaction(U, 'readwrite', { durability: 'relaxed' });
        await r.store.put(s), await r.done;
      }
      async getTimestamp(e) {
        return (await (await this.getDb()).get(U, this._getId(e)))?.timestamp;
      }
      async expireEntries(e, t) {
        let s = await (await this.getDb())
            .transaction(U, 'readwrite')
            .store.index('timestamp')
            .openCursor(null, 'prev'),
          r = [],
          a = 0;
        for (; s; ) {
          let n = s.value;
          n.cacheName === this._cacheName &&
            ((e && n.timestamp < e) || (t && a >= t) ? (s.delete(), r.push(n.url)) : a++),
            (s = await s.continue());
        }
        return r;
      }
      async getDb() {
        return (
          this._db ||
            (this._db = await A(ut, 1, { upgrade: this._upgradeDbAndDeleteOldDbs.bind(this) })),
          this._db
        );
      }
    },
    dt = class {
      constructor(e, t = {}) {
        c(this, '_isRunning', !1);
        c(this, '_rerunRequested', !1);
        c(this, '_maxEntries');
        c(this, '_maxAgeSeconds');
        c(this, '_matchOptions');
        c(this, '_cacheName');
        c(this, '_timestampModel');
        (this._maxEntries = t.maxEntries),
          (this._maxAgeSeconds = t.maxAgeSeconds),
          (this._matchOptions = t.matchOptions),
          (this._cacheName = e),
          (this._timestampModel = new ht(e));
      }
      async expireEntries() {
        if (this._isRunning) {
          this._rerunRequested = !0;
          return;
        }
        this._isRunning = !0;
        let e = this._maxAgeSeconds ? Date.now() - this._maxAgeSeconds * 1e3 : 0,
          t = await this._timestampModel.expireEntries(e, this._maxEntries),
          s = await self.caches.open(this._cacheName);
        for (let r of t) await s.delete(r, this._matchOptions);
        (this._isRunning = !1),
          this._rerunRequested && ((this._rerunRequested = !1), this.expireEntries());
      }
      async updateTimestamp(e) {
        await this._timestampModel.setTimestamp(e, Date.now());
      }
      async isURLExpired(e) {
        if (!this._maxAgeSeconds) return !1;
        let t = await this._timestampModel.getTimestamp(e),
          s = Date.now() - this._maxAgeSeconds * 1e3;
        return t !== void 0 ? t < s : !0;
      }
      async delete() {
        (this._rerunRequested = !1),
          await this._timestampModel.expireEntries(Number.POSITIVE_INFINITY);
      }
    },
    pt = (e) => {
      B.add(e);
    },
    f = class {
      constructor(e = {}) {
        c(this, '_config');
        c(this, '_cacheExpirations');
        (this._config = e),
          (this._cacheExpirations = new Map()),
          this._config.maxAgeFrom || (this._config.maxAgeFrom = 'last-fetched'),
          this._config.purgeOnQuotaError && pt(() => this.deleteCacheAndMetadata());
      }
      _getCacheExpiration(e) {
        if (e === E.getRuntimeName()) throw new h('expire-custom-caches-only');
        let t = this._cacheExpirations.get(e);
        return (t || ((t = new dt(e, this._config)), this._cacheExpirations.set(e, t)), t);
      }
      cachedResponseWillBeUsed({ event: e, cacheName: t, request: s, cachedResponse: r }) {
        if (!r) return null;
        let a = this._isResponseDateFresh(r),
          n = this._getCacheExpiration(t),
          o = this._config.maxAgeFrom === 'last-used',
          i = (async () => {
            o && (await n.updateTimestamp(s.url)), await n.expireEntries();
          })();
        try {
          e.waitUntil(i);
        } catch {}
        return a ? r : null;
      }
      _isResponseDateFresh(e) {
        if (this._config.maxAgeFrom === 'last-used') return !0;
        let t = Date.now();
        if (!this._config.maxAgeSeconds) return !0;
        let s = this._getDateHeaderTimestamp(e);
        return s === null ? !0 : s >= t - this._config.maxAgeSeconds * 1e3;
      }
      _getDateHeaderTimestamp(e) {
        if (!e.headers.has('date')) return null;
        let t = e.headers.get('date'),
          s = new Date(t).getTime();
        return Number.isNaN(s) ? null : s;
      }
      async cacheDidUpdate({ cacheName: e, request: t }) {
        let s = this._getCacheExpiration(e);
        await s.updateTimestamp(t.url), await s.expireEntries();
      }
      async deleteCacheAndMetadata() {
        for (let [e, t] of this._cacheExpirations) await self.caches.delete(e), await t.delete();
        this._cacheExpirations = new Map();
      }
    },
    gt = 'serwist-google-analytics',
    ft = 2880,
    mt = /^\/(\w+\/)?collect/,
    wt =
      (e) =>
      async ({ queue: t }) => {
        let s;
        for (; (s = await t.shiftRequest()); ) {
          let { request: r, timestamp: a } = s,
            n = new URL(r.url);
          try {
            let o =
                r.method === 'POST' ? new URLSearchParams(await r.clone().text()) : n.searchParams,
              i = a - (Number(o.get('qt')) || 0),
              l = Date.now() - i;
            if ((o.set('qt', String(l)), e.parameterOverrides))
              for (let u of Object.keys(e.parameterOverrides)) {
                let d = e.parameterOverrides[u];
                o.set(u, d);
              }
            typeof e.hitFilter == 'function' && e.hitFilter.call(null, o),
              await fetch(
                new Request(n.origin + n.pathname, {
                  body: o.toString(),
                  method: 'POST',
                  mode: 'cors',
                  credentials: 'omit',
                  headers: { 'Content-Type': 'text/plain' },
                }),
              );
          } catch (o) {
            throw (await t.unshiftRequest(s), o);
          }
        }
      },
    yt = (e) => {
      let t = ({ url: r }) => r.hostname === 'www.google-analytics.com' && mt.test(r.pathname),
        s = new ve({ plugins: [e] });
      return [new p(t, s, 'GET'), new p(t, s, 'POST')];
    },
    Et = (e) => {
      let t = ({ url: r }) =>
          r.hostname === 'www.google-analytics.com' && r.pathname === '/analytics.js',
        s = new _({ cacheName: e });
      return new p(t, s, 'GET');
    },
    Nt = (e) => {
      let t = ({ url: r }) =>
          r.hostname === 'www.googletagmanager.com' && r.pathname === '/gtag/js',
        s = new _({ cacheName: e });
      return new p(t, s, 'GET');
    },
    _t = (e) => {
      let t = ({ url: r }) => r.hostname === 'www.googletagmanager.com' && r.pathname === '/gtm.js',
        s = new _({ cacheName: e });
      return new p(t, s, 'GET');
    },
    $e = ({ serwist: e, cacheName: t, ...s }) => {
      let r = E.getGoogleAnalyticsName(t),
        a = new Re(gt, { maxRetentionTime: ft, onSync: wt(s) }),
        n = [_t(r), Et(r), Nt(r), ...yt(a)];
      for (let o of n) e.registerRoute(o);
    },
    Rt = class {
      constructor({ fallbackUrls: e, serwist: t }) {
        c(this, '_fallbackUrls');
        c(this, '_serwist');
        (this._fallbackUrls = e), (this._serwist = t);
      }
      async handlerDidError(e) {
        for (let t of this._fallbackUrls)
          if (typeof t == 'string') {
            let s = await this._serwist.matchPrecache(t);
            if (s !== void 0) return s;
          } else if (t.matcher(e)) {
            let s = await this._serwist.matchPrecache(t.url);
            if (s !== void 0) return s;
          }
      }
    };
  var P = class extends x {
    async _handle(e, t) {
      let s = [],
        r = await t.cacheMatch(e),
        a;
      if (!r)
        try {
          r = await t.fetchAndCachePut(e);
        } catch (n) {
          n instanceof Error && (a = n);
        }
      if (!r) throw new h('no-response', { url: e.url, error: a });
      return r;
    }
  };
  var I = class extends x {
      constructor(e = {}) {
        super(e), this.plugins.some((t) => 'cacheWillUpdate' in t) || this.plugins.unshift(Z);
      }
      async _handle(e, t) {
        let s = [],
          r = t.fetchAndCachePut(e).catch(() => {});
        t.waitUntil(r);
        let a = await t.cacheMatch(e),
          n;
        if (!a)
          try {
            a = await r;
          } catch (o) {
            o instanceof Error && (n = o);
          }
        if (!a) throw new h('no-response', { url: e.url, error: n });
        return a;
      }
    },
    bt = class extends p {
      constructor(e, t) {
        let s = ({ request: r }) => {
          let a = e.getUrlsToPrecacheKeys();
          for (let n of qe(r.url, t)) {
            let o = a.get(n);
            if (o) return { cacheKey: o, integrity: e.getIntegrityForPrecacheKey(o) };
          }
        };
        super(s, e.precacheStrategy);
      }
    },
    vt = class {
      constructor({ precacheController: e }) {
        c(this, '_precacheController');
        c(this, 'cacheKeyWillBeUsed', async ({ request: e, params: t }) => {
          let s = t?.cacheKey || this._precacheController.getPrecacheKeyForUrl(e.url);
          return s ? new Request(s, { headers: e.headers }) : e;
        });
        this._precacheController = e;
      }
    },
    xt = (e, t = {}) => {
      let {
        cacheName: s,
        plugins: r = [],
        fetchOptions: a,
        matchOptions: n,
        fallbackToNetwork: o,
        directoryIndex: i,
        ignoreURLParametersMatching: l,
        cleanURLs: u,
        urlManipulation: d,
        cleanupOutdatedCaches: w,
        concurrency: v = 10,
        navigateFallback: L,
        navigateFallbackAllowlist: R,
        navigateFallbackDenylist: m,
      } = t ?? {};
      return {
        precacheStrategyOptions: {
          cacheName: E.getPrecacheName(s),
          plugins: [...r, new vt({ precacheController: e })],
          fetchOptions: a,
          matchOptions: n,
          fallbackToNetwork: o,
        },
        precacheRouteOptions: {
          directoryIndex: i,
          ignoreURLParametersMatching: l,
          cleanURLs: u,
          urlManipulation: d,
        },
        precacheMiscOptions: {
          cleanupOutdatedCaches: w,
          concurrency: v,
          navigateFallback: L,
          navigateFallbackAllowlist: R,
          navigateFallbackDenylist: m,
        },
      };
    },
    Le = class {
      constructor({
        precacheEntries: e,
        precacheOptions: t,
        skipWaiting: s = !1,
        importScripts: r,
        navigationPreload: a = !1,
        cacheId: n,
        clientsClaim: o = !1,
        runtimeCaching: i,
        offlineAnalyticsConfig: l,
        disableDevLogs: u = !1,
        fallbacks: d,
        requestRules: w,
      } = {}) {
        c(this, '_urlsToCacheKeys', new Map());
        c(this, '_urlsToCacheModes', new Map());
        c(this, '_cacheKeysToIntegrities', new Map());
        c(this, '_concurrentPrecaching');
        c(this, '_precacheStrategy');
        c(this, '_routes');
        c(this, '_defaultHandlerMap');
        c(this, '_catchHandler');
        c(this, '_requestRules');
        let {
          precacheStrategyOptions: v,
          precacheRouteOptions: L,
          precacheMiscOptions: R,
        } = xt(this, t);
        if (
          ((this._concurrentPrecaching = R.concurrency),
          (this._precacheStrategy = new xe(v)),
          (this._routes = new Map()),
          (this._defaultHandlerMap = new Map()),
          (this._requestRules = w),
          (this.handleInstall = this.handleInstall.bind(this)),
          (this.handleActivate = this.handleActivate.bind(this)),
          (this.handleFetch = this.handleFetch.bind(this)),
          (this.handleCache = this.handleCache.bind(this)),
          r && r.length > 0 && self.importScripts(...r),
          a && Te(),
          n !== void 0 && Ae({ prefix: n }),
          s
            ? self.skipWaiting()
            : self.addEventListener('message', (m) => {
                m.data && m.data.type === 'SKIP_WAITING' && self.skipWaiting();
              }),
          o && ie(),
          e && e.length > 0 && this.addToPrecacheList(e),
          R.cleanupOutdatedCaches && oe(v.cacheName),
          this.registerRoute(new bt(this, L)),
          R.navigateFallback &&
            this.registerRoute(
              new De(this.createHandlerBoundToUrl(R.navigateFallback), {
                allowlist: R.navigateFallbackAllowlist,
                denylist: R.navigateFallbackDenylist,
              }),
            ),
          l !== void 0 &&
            (typeof l == 'boolean' ? l && $e({ serwist: this }) : $e({ ...l, serwist: this })),
          i !== void 0)
        ) {
          if (d !== void 0) {
            let m = new Rt({ fallbackUrls: d.entries, serwist: this });
            i.forEach((V) => {
              V.handler instanceof x &&
                !V.handler.plugins.some((Ve) => 'handlerDidError' in Ve) &&
                V.handler.plugins.push(m);
            });
          }
          for (let m of i) this.registerCapture(m.matcher, m.handler, m.method);
        }
        u && Ne();
      }
      get precacheStrategy() {
        return this._precacheStrategy;
      }
      get routes() {
        return this._routes;
      }
      addEventListeners() {
        self.addEventListener('install', this.handleInstall),
          self.addEventListener('activate', this.handleActivate),
          self.addEventListener('fetch', this.handleFetch),
          self.addEventListener('message', this.handleCache);
      }
      addToPrecacheList(e) {
        let t = [];
        for (let s of e) {
          typeof s == 'string'
            ? t.push(s)
            : s && !s.integrity && s.revision === void 0 && t.push(s.url);
          let { cacheKey: r, url: a } = Oe(s),
            n = typeof s != 'string' && s.revision ? 'reload' : 'default';
          if (this._urlsToCacheKeys.has(a) && this._urlsToCacheKeys.get(a) !== r)
            throw new h('add-to-cache-list-conflicting-entries', {
              firstEntry: this._urlsToCacheKeys.get(a),
              secondEntry: r,
            });
          if (typeof s != 'string' && s.integrity) {
            if (
              this._cacheKeysToIntegrities.has(r) &&
              this._cacheKeysToIntegrities.get(r) !== s.integrity
            )
              throw new h('add-to-cache-list-conflicting-integrities', { url: a });
            this._cacheKeysToIntegrities.set(r, s.integrity);
          }
          this._urlsToCacheKeys.set(a, r), this._urlsToCacheModes.set(a, n);
        }
        if (t.length > 0) {
          let s = `Serwist is precaching URLs without revision info: ${t.join(', ')}
This is generally NOT safe. Learn more at https://bit.ly/wb-precache`;
          console.warn(s);
        }
      }
      handleInstall(e) {
        return (
          this.registerRequestRules(e),
          M(e, async () => {
            let t = new ke();
            this.precacheStrategy.plugins.push(t),
              await Pe(
                this._concurrentPrecaching,
                Array.from(this._urlsToCacheKeys.entries()),
                async ([a, n]) => {
                  let o = this._cacheKeysToIntegrities.get(n),
                    i = this._urlsToCacheModes.get(a),
                    l = new Request(a, { integrity: o, cache: i, credentials: 'same-origin' });
                  await Promise.all(
                    this.precacheStrategy.handleAll({
                      event: e,
                      request: l,
                      url: new URL(l.url),
                      params: { cacheKey: n },
                    }),
                  );
                },
              );
            let { updatedURLs: s, notUpdatedURLs: r } = t;
            return { updatedURLs: s, notUpdatedURLs: r };
          })
        );
      }
      async registerRequestRules(e) {
        if (this._requestRules && e?.addRoutes)
          try {
            await e.addRoutes(this._requestRules), (this._requestRules = void 0);
          } catch (t) {
            throw t;
          }
      }
      handleActivate(e) {
        return M(e, async () => {
          let t = await self.caches.open(this.precacheStrategy.cacheName),
            s = await t.keys(),
            r = new Set(this._urlsToCacheKeys.values()),
            a = [];
          for (let n of s) r.has(n.url) || (await t.delete(n), a.push(n.url));
          return { deletedCacheRequests: a };
        });
      }
      handleFetch(e) {
        let { request: t } = e,
          s = this.handleRequest({ request: t, event: e });
        s && e.respondWith(s);
      }
      handleCache(e) {
        if (e.data && e.data.type === 'CACHE_URLS') {
          let { payload: t } = e.data,
            s = Promise.all(
              t.urlsToCache.map((r) => {
                let a;
                return (
                  typeof r == 'string' ? (a = new Request(r)) : (a = new Request(...r)),
                  this.handleRequest({ request: a, event: e })
                );
              }),
            );
          e.waitUntil(s), e.ports?.[0] && s.then(() => e.ports[0].postMessage(!0));
        }
      }
      setDefaultHandler(e, t = 'GET') {
        this._defaultHandlerMap.set(t, q(e));
      }
      setCatchHandler(e) {
        this._catchHandler = q(e);
      }
      registerCapture(e, t, s) {
        let r = Ue(e, t, s);
        return (this.registerRoute(r), r);
      }
      registerRoute(e) {
        this._routes.has(e.method) || this._routes.set(e.method, []),
          this._routes.get(e.method).push(e);
      }
      unregisterRoute(e) {
        if (!this._routes.has(e.method))
          throw new h('unregister-route-but-not-found-with-method', { method: e.method });
        let t = this._routes.get(e.method).indexOf(e);
        if (t > -1) this._routes.get(e.method).splice(t, 1);
        else throw new h('unregister-route-route-not-registered');
      }
      getUrlsToPrecacheKeys() {
        return this._urlsToCacheKeys;
      }
      getPrecachedUrls() {
        return [...this._urlsToCacheKeys.keys()];
      }
      getPrecacheKeyForUrl(e) {
        let t = new URL(e, location.href);
        return this._urlsToCacheKeys.get(t.href);
      }
      getIntegrityForPrecacheKey(e) {
        return this._cacheKeysToIntegrities.get(e);
      }
      async matchPrecache(e) {
        let t = e instanceof Request ? e.url : e,
          s = this.getPrecacheKeyForUrl(t);
        if (s) return (await self.caches.open(this.precacheStrategy.cacheName)).match(s);
      }
      createHandlerBoundToUrl(e) {
        let t = this.getPrecacheKeyForUrl(e);
        if (!t) throw new h('non-precached-url', { url: e });
        return (s) => (
          (s.request = new Request(e)),
          (s.params = { cacheKey: t, ...s.params }),
          this.precacheStrategy.handle(s)
        );
      }
      handleRequest({ request: e, event: t }) {
        let s = new URL(e.url, location.href);
        if (!s.protocol.startsWith('http')) return;
        let r = s.origin === location.origin,
          { params: a, route: n } = this.findMatchingRoute({
            event: t,
            request: e,
            sameOrigin: r,
            url: s,
          }),
          o = n?.handler,
          i = [],
          l = e.method;
        if ((!o && this._defaultHandlerMap.has(l) && (o = this._defaultHandlerMap.get(l)), !o))
          return;
        let u;
        try {
          u = o.handle({ url: s, request: e, event: t, params: a });
        } catch (w) {
          u = Promise.reject(w);
        }
        let d = n?.catchHandler;
        return (
          u instanceof Promise &&
            (this._catchHandler || d) &&
            (u = u.catch(async (w) => {
              if (d)
                try {
                  return await d.handle({ url: s, request: e, event: t, params: a });
                } catch (v) {
                  v instanceof Error && (w = v);
                }
              if (this._catchHandler)
                return this._catchHandler.handle({ url: s, request: e, event: t });
              throw w;
            })),
          u
        );
      }
      findMatchingRoute({ url: e, sameOrigin: t, request: s, event: r }) {
        let a = this._routes.get(s.method) || [];
        for (let n of a) {
          let o,
            i = n.match({ url: e, sameOrigin: t, request: s, event: r });
          if (i)
            return (
              (o = i),
              ((Array.isArray(o) && o.length === 0) ||
                (i.constructor === Object && Object.keys(i).length === 0) ||
                typeof i == 'boolean') &&
                (o = void 0),
              { route: n, params: o }
            );
        }
        return {};
      }
    };
  var Dt =
      typeof self < 'u' &&
      (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1'),
    St = [
      { url: '/', revision: '7c0ce3d702f7a37d' },
      { url: '/manifest.json', revision: '7c0ce3d702f7a37d' },
      { url: '/icons/brand-icon.webp', revision: '7c0ce3d702f7a37d' },
      { url: '/icons/icon-192.png', revision: '7c0ce3d702f7a37d' },
      { url: '/icons/icon-512.png', revision: '7c0ce3d702f7a37d' },
    ],
    Tt = ({ url: e, request: t }) =>
      e.origin !== self.location.origin
        ? !1
        : !!(
            e.pathname.startsWith('/_next/static/') ||
            e.pathname.startsWith('/icons/') ||
            t.destination === 'font'
          ),
    qt = ({ url: e, request: t }) =>
      e.origin !== self.location.origin
        ? !1
        : !!(
            t.destination === 'image' ||
            e.pathname.startsWith('/_next/image') ||
            e.pathname.startsWith('/uploads/') ||
            /^\/api\/books\/[^/]+\/cover/.test(e.pathname)
          ),
    Ct = ({ url: e }) => /^\/api\/books\/[^/]+\/pages/.test(e.pathname),
    At = ({ url: e }) =>
      e.pathname === '/api/dictionary' &&
      e.searchParams.get('stream') !== '1' &&
      e.searchParams.get('fast') !== '1',
    Ot = ({ url: e, request: t }) =>
      e.origin === self.location.origin && e.pathname === '/api/tts' && t.method === 'GET',
    kt = ({ url: e }) => e.pathname.startsWith('/api/og/'),
    Ut = ({ url: e }) => e.origin === self.location.origin && e.pathname.startsWith('/books/read/'),
    Pt = ['/admin', '/api/admin', '/api/auth', '/api/health', '/api/sync'],
    $ = (e) => Pt.some((t) => e === t || e.startsWith(`${t}/`)),
    It = ({ url: e, request: t }) =>
      e.origin === self.location.origin &&
      t.method === 'GET' &&
      t.headers.get('RSC') === '1' &&
      !$(e.pathname),
    $t = [
      '/api/books',
      '/api/authors',
      '/api/genres',
      '/api/quotes',
      '/api/blog',
      '/api/reviews',
      '/api/recommendations',
      '/api/challenges',
    ],
    Lt = ({ url: e }) =>
      e.origin !== self.location.origin || e.pathname.endsWith('/download')
        ? !1
        : $t.some((t) => e.pathname === t || e.pathname.startsWith(`${t}/`));
  async function Vt(e) {
    if (e.method !== 'POST') return null;
    try {
      let s = await e
          .clone()
          .json()
          .catch(() => null),
        r = s && typeof s.word == 'string' ? s.word.trim().toLowerCase() : '';
      if (!r) return null;
      let a =
          s && typeof s.context == 'string'
            ? s.context.replace(/\s+/g, ' ').trim().slice(0, 280).toLowerCase()
            : '',
        n = `/api/dictionary?w=${encodeURIComponent(r)}&c=${encodeURIComponent(a)}`;
      return new Request(n, { method: 'GET' });
    } catch {
      return null;
    }
  }
  async function Ft(e, t) {
    let s = await Vt(e),
      r = e.clone();
    if (!s) return fetch(r);
    let a = await caches.open('bookzi-dictionary-v2'),
      n = await a.match(s),
      o = fetch(r)
        .then(async (i) => {
          if (i.ok && i.status === 200)
            try {
              await a.put(s, i.clone());
            } catch {}
          return i;
        })
        .catch((i) => {
          if (n) return n;
          throw i;
        });
    return n ? (t.waitUntil(o.then(() => {}).catch(() => {})), n) : o;
  }
  self.addEventListener('activate', (e) => {
    e.waitUntil(
      (async () => {
        let t = new k('bookzi-sync-queue');
        for (let a of await t.getAll()) await t.deleteEntry(a.id);
        let s = [
            'bookzi-pages',
            'bookzi-fresh-api',
            'bookzi-api',
            'ketab-pages',
            'bookzi-dictionary',
          ],
          r = await caches.keys();
        await Promise.all(
          r.filter((a) => s.includes(a) || /^bookzi-reader-/.test(a)).map((a) => caches.delete(a)),
        );
        for (let a of ['bookzi-nav', 'bookzi-rsc']) {
          if (!r.includes(a)) continue;
          let n = await caches.open(a),
            o = await n.keys();
          await Promise.all(
            o
              .filter((i) => {
                try {
                  return $(new URL(i.url).pathname);
                } catch {
                  return !1;
                }
              })
              .map((i) => n.delete(i)),
          );
        }
      })(),
    );
  });
  var Bt = new Le({
    precacheEntries: [...(self.__SW_MANIFEST || []), ...St],
    skipWaiting: !0,
    clientsClaim: !0,
    navigationPreload: !0,
    disableDevLogs: !0,
    runtimeCaching: [
      {
        matcher: Tt,
        handler: Dt
          ? new _({
              cacheName: 'bookzi-static',
              networkTimeoutSeconds: 3,
              plugins: [new f({ maxEntries: 200, maxAgeSeconds: 3600 * 24 * 180 })],
            })
          : new P({
              cacheName: 'bookzi-static',
              plugins: [new f({ maxEntries: 200, maxAgeSeconds: 3600 * 24 * 180 })],
            }),
      },
      {
        matcher: qt,
        method: 'GET',
        handler: new P({
          cacheName: 'bookzi-images',
          plugins: [new f({ maxEntries: 500, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      {
        matcher: Ct,
        method: 'GET',
        handler: new I({
          cacheName: 'bookzi-book-content',
          plugins: [new f({ maxEntries: 500, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      { matcher: At, method: 'POST', handler: ({ request: e, event: t }) => Ft(e, t) },
      {
        matcher: Ot,
        method: 'GET',
        handler: new P({
          cacheName: 'bookzi-tts-audio',
          plugins: [new f({ maxEntries: 600, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      {
        matcher: kt,
        method: 'GET',
        handler: new I({
          cacheName: 'bookzi-og',
          plugins: [new f({ maxEntries: 200, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      {
        matcher: Ut,
        method: 'GET',
        handler: new _({
          cacheName: 'bookzi-nav',
          networkTimeoutSeconds: 2,
          plugins: [new f({ maxEntries: 250, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      {
        matcher: It,
        method: 'GET',
        handler: new _({
          cacheName: 'bookzi-rsc',
          networkTimeoutSeconds: 2,
          plugins: [new f({ maxEntries: 250, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      {
        matcher: Lt,
        method: 'GET',
        handler: new I({
          cacheName: 'bookzi-public-api',
          plugins: [new f({ maxEntries: 400, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
      {
        matcher: ({ url: e, request: t }) => t.mode === 'navigate' && !$(e.pathname),
        handler: new _({
          cacheName: 'bookzi-nav',
          networkTimeoutSeconds: 2,
          plugins: [new f({ maxEntries: 250, maxAgeSeconds: 3600 * 24 * 180 })],
        }),
      },
    ],
    fallbacks: {
      entries: [
        {
          url: '/',
          matcher: ({ request: e }) => {
            if (e.mode !== 'navigate') return !1;
            try {
              return !$(new URL(e.url).pathname);
            } catch {
              return !0;
            }
          },
        },
      ],
    },
  });
  Bt.addEventListeners();
})();
