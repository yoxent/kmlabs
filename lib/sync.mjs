import {
  syncFailure,
  pullIsSafe,
  draftAfterAdopt,
  tabAfterSync,
  inputsWithRateSet,
  rateSetInputs,
  productsWithRateSet,
  noteLibraryRead,
  keepUnreadLibraryRows,
  carryUnsentInventory,
  unsentReverseKeys,
  mergeInvoices,
  mergeVoidedInvoices,
  twinInvoiceIds,
  refusedPaymentWrites,
  quoteGrandTotal,
} from "./shop-model.mjs";
import { keepUnreversedTicks, normalizeCompletedPrints, normalizePrintStamps } from "./domain-production-prints.mjs";
import { money, stamp } from "./dom.mjs";

/**
 * Cross-device sync controller. The client passes closed-over helpers as deps;
 * rate-set tombstones stay in the client and are read via getDeletedRateSetIds.
 */
export function createSync(deps) {
  function storage() {
    if (deps.storage) return deps.storage;
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch (e) {
      return null;
    }
  }
  function lsGet(key) {
    var s = storage();
    if (!s) return null;
    try {
      return s.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function lsSet(key, value) {
    var s = storage();
    if (!s) return;
    try {
      s.setItem(key, value);
    } catch (e) {
      /* private mode */
    }
  }
  function lsRemove(key) {
    var s = storage();
    if (!s) return;
    try {
      s.removeItem(key);
    } catch (e) {
      /* private mode */
    }
  }

  var stateHost = {
    get state() {
      return deps.getState();
    },
    set state(next) {
      deps.setState(next);
    },
  };

  function writeStored(text) {
    return deps.writeStored(text);
  }
  var orderFormBase = deps.orderFormBase;
  /* Spools, colors and printers this page has held (see `noteLibraryRead`). Grows
     only: it is what lets a conflict retry tell "another device added this" from
     "this page deleted it". */
  var libraryRead = noteLibraryRead(null);
  function rateIsDirty() {
    return deps.rateIsDirty();
  }
  function openSlot() {
    return deps.openSlot();
  }
  function rateSetsList() {
    return deps.rateSetsList();
  }
  function getDeletedRateSetIds() {
    var list = deps.getDeletedRateSetIds ? deps.getDeletedRateSetIds() : [];
    return Array.isArray(list) ? list : [];
  }
  function normalizeState(raw) {
    return deps.normalizeState(raw);
  }
  function normalizeQuote(q) {
    return deps.normalizeQuote(q);
  }
  function tabExists(id) {
    return deps.tabExists(id);
  }
  function rehomeTestQuoteNumbers() {
    return deps.rehomeTestQuoteNumbers();
  }
  function rememberMissingProduction() {
    return deps.rememberMissingProduction();
  }
  function syncInputs() {
    return deps.syncInputs();
  }
  function syncFilamentLibrary() {
    return deps.syncFilamentLibrary();
  }
  function syncPrinterLibrary() {
    return deps.syncPrinterLibrary();
  }
  function syncRateBar() {
    return deps.syncRateBar();
  }
  function renderTabBar() {
    return deps.renderTabBar();
  }
  function applyTab() {
    return deps.applyTab();
  }
  function writeSectionPath(tab, mode) {
    return deps.writeSectionPath(tab, mode);
  }
  function renderQuote() {
    return deps.renderQuote();
  }
  function renderOrders() {
    return deps.renderOrders();
  }
  function render() {
    return deps.render();
  }
  function toast(msg) {
    return deps.toast(msg);
  }
  /* A click the record beat on a 409 is gone from the ledger: the retry keeps the
     inventory and the record saying the same thing, so the adopt repaints it undone.
     Say so instead of letting it look like a stray repaint. `lost` comes from
     carryUnsentInventory; the order is named only when every dropped click is its. */
  function reportLostInventory(lost) {
    if (!lost || !lost.length) return;
    var verbs = {};
    lost.forEach(function (l) { verbs[l.verb] = true; });
    var names = Object.keys(verbs);
    var what = names.length === 1 ? names[0] : "stock change";
    var quoteId = lost[0].quoteId;
    var sameQuote = lost.every(function (l) { return l.quoteId === quoteId; });
    var at = "";
    if (sameQuote) {
      var rec = (stateHost.state.quotes || []).filter(function (q) { return q && q.id === quoteId; })[0];
      if (rec) at = String(quoteDisplayNumber(rec) || "").trim();
    }
    var msg = lost.length === 1
      ? "another device changed this print first, so your " + what + " was not kept."
      : "another device changed these prints first, so " + lost.length + " of your stock changes were not kept.";
    toast(at ? at + ": " + msg : msg.charAt(0).toUpperCase() + msg.slice(1));
  }
  /* A closed order's ledger is the stored one: a write that cannot settle it is
     replaced by the stored rows, and the page repaints as if nothing had been
     typed. Name the order and the rule that refused it, or money that vanished
     reads as a stray refresh. `refused` comes from refusedPaymentWrites. */
  function reportRefusedPayments(refused) {
    if (!refused || !refused.length) return;
    var first = refused[0];
    var rec = (stateHost.state.quotes || []).filter(function (q) {
      return q && q.id === first.quoteId;
    })[0];
    var at = rec ? String(quoteDisplayNumber(rec) || "").trim() : "";
    var why;
    if (first.reason === "lower") why = "a paid amount cannot go down";
    else if (first.reason === "paper") {
      why = "the ledger cannot pass the paper total" + (rec ? " of " + money(quoteGrandTotal(rec)) : "");
    } else if (first.reason === "rows") why = "every paid row stays on the order";
    else why = "the stored ledger is the one kept";
    var msg = "the payment was not kept, because " + why + ".";
    if (refused.length > 1) {
      msg += " " + (refused.length - 1) + " more orders kept their stored payments.";
    }
    toast(at ? at + ": " + msg : msg.charAt(0).toUpperCase() + msg.slice(1));
  }
  function gateError(msg) {
    return deps.gateError(msg);
  }
  function gateShow() {
    return deps.gateShow();
  }
  function refreshStop() {
    return deps.refreshStop();
  }
  function findRecord(id) {
    return deps.findRecord(id);
  }
  function ensureCurrentQuote() {
    return deps.ensureCurrentQuote();
  }
  function quoteDisplayNumber(q) {
    return deps.quoteDisplayNumber(q);
  }
  function setQuoteNumberDisplay(text) {
    return deps.setQuoteNumberDisplay(text);
  }
  function qEls() {
    return deps.qEls || {};
  }

    /* ---------------- cross-device sync ---------------- */
  
    /* The server holds one shared dataset for the business. localStorage stays the
       offline cache: the app always opens from it, then reconciles with the server
       when a code is present and the network answers. */
    var SYNC = {
      codeKey: "kmlabs.sync.code",
      lockKey: "kmlabs.sync.lock",
      /* Set whenever local stateHost.state holds an edit the server has not accepted. It
         lives in localStorage because the in-memory queue does not survive a
         reload: a device locked out mid-save would otherwise come back, pull the
         server's older copy, and silently replace the edit. */
      dirtyKey: "kmlabs.sync.dirty",
      dirty: false,
      /* True when this device may talk to the shared copy. It used to mean "a code
         is stored here"; the session now lives in an HttpOnly cookie, so this is
         only ever set from the answer to a real request. Named for what it means so
         no later reader assumes a secret is behind it. */
      signedIn: false,
      code: "",
      online: false,        /* last server contact succeeded */
      tried: false,         /* a sync attempt has completed at least once */
      starting: false,      /* the first pull of this page is still in flight */
      adopted: false,       /* this page has read the shop's copy at least once */
      pushing: false,
      pending: false,
      lastError: "",
      lastSyncAt: "",
      revision: null,       /* the server revision this client last saw */
      timer: null,          /* Customers-tab refresh timer */
      editGen: 0,           /* bumps on every local commit() */
      ackedGen: 0,          /* editGen last reconciled with a finished sync */
      remoteDirty: false,   /* a newer server revision arrived while we were editing */
    };
    var syncTimer = null;
    /* A read retry, when a write is queued on a page that never read the shop. */
    var pullRetry = null;
  
    /* True once this device holds a session. The cookie itself is HttpOnly, so the
       page can neither read nor store it; a reload finds out by asking the server
       (see gateStart). */
    var SESSION_MARK = "session";
  
    function syncInit() {
      /* An older build kept the access code here. A session replaced it, so any
         leftover is removed rather than left on disk as a working secret. */
      try {
        if (lsGet(SYNC.codeKey)) lsRemove(SYNC.codeKey);
      } catch (e) { /* private mode: nothing was stored anyway */ }
      /* A reload while an edit was still unsaved must not start by pulling: the
         reply would replace it. The flag survives reloads; the queue does not. */
      SYNC.dirty = readDirty();
      renderSyncStatus();
      if (!SYNC.code) return;
      if (SYNC.dirty) {
        /* A write was lost, or one is queued. Still pull first: the flag can reach
           a page whose book is not the shop's (a fresh copy of the starter book),
           and the old order sent that book over the stored one before anything
           had been read. The pull adopts, then the queue goes with it. */
        SYNC.pending = true;
        startWithPull();
        return;
      }
      startWithPull();
    }
  
    /* The page's first pull, with writes held until it settles. */
    function startWithPull() {
      if (SYNC.starting) return;
      SYNC.starting = true;
      void syncPull({ force: true }).then(function () {
        SYNC.starting = false;
        if (!SYNC.pending) return;
        if (SYNC.adopted) { void flushPush(); return; }
        /* The read did not land, so the queued write waits for the next one: a
           page that has never seen the shop's copy has nothing it may publish.
           Asked again after the pause a refused write already uses. */
        if (SYNC.code && !pullRetry) {
          pullRetry = setTimeout(function () { pullRetry = null; startWithPull(); }, 350);
        }
      });
    }
  
    /* Sets whether this device may sync. There is no secret to write down: the
       session is a cookie the browser holds for us. */
    function applySyncCode(signedIn) {
      SYNC.code = signedIn ? SESSION_MARK : "";
      renderSyncStatus();
      if (SYNC.code) startWithPull();
      else { SYNC.online = false; SYNC.lastError = ""; renderSyncStatus(); }
    }
  
    function syncHeaders() {
      /* The session travels in the cookie, so no credential is put in a header any
         more. `credentials: same-origin` on each fetch is what sends it. */
      return { "content-type": "application/json" };
    }
  
    /* Mark, or clear, the fact that this device is holding an edit the server has
       not accepted. Written through to localStorage so it survives a reload while
       the gate is up; that is the case where the old code lost data. */
    function setDirty(on) {
      SYNC.dirty = !!on;
      try {
        if (on) lsSet(SYNC.dirtyKey, "1");
        else lsRemove(SYNC.dirtyKey);
      } catch (e) { /* private mode: the in-memory flag still guards this session */ }
    }
  
    function readDirty() {
      try { return lsGet(SYNC.dirtyKey) === "1"; } catch (e) { return false; }
    }
  
    function renderSyncStatus() {
      /* A visible banner, so a failed save is never mistaken for shared data. */
      if (typeof document === "undefined") return;
      var b = document.getElementById("syncBanner");
      if (!b) return;
      var show = !!SYNC.code && SYNC.tried && !SYNC.online;
      b.textContent = show ? "Showing local data — the shared copy could not be reached." : "";
      b.className = "banner" + (show ? " show" : "");
    }
  
    /* The server is the source of truth for the shared dataset, but not for a
       quote this device is in the middle of editing. */
    /* The server owns the shared dataset: inputs, products, quotes. `current` is
       the draft being edited on THIS device and is never taken from the server —
       otherwise two devices would share one draft, generate the same record id,
       and silently overwrite each other's save. The open tab is local too: the
       reply to a save still names the tab that was open when that request left,
       and applying it would jump back after the user has already moved on. */
    function cloneQuote(q) {
      if (!q) return null;
      return normalizeQuote(JSON.parse(JSON.stringify(q)));
    }
  
    function quoteIn(list, id) {
      if (!id || !list) return null;
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) return list[i];
      }
      return null;
    }
  
    var DELETED_IDS_KEY = "kmlabs.deletedQuoteIds";
    var pendingDeletedIds = [];
    (function loadPendingDeletes() {
      try {
        var raw = lsGet(DELETED_IDS_KEY);
        var list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return;
        pendingDeletedIds = list.filter(function (id) { return typeof id === "string" && id; });
      } catch (e) { pendingDeletedIds = []; }
    })();
  
    /* A product the person actually deleted. The server re-imposes any product a
       save merely omits, because a page loaded before that product existed cannot
       tell "gone" from "never seen it". Naming the id is what makes the deletion
       real, so the same queued-and-acknowledged pattern as quotes is used. */
    var DELETED_PRODUCTS_KEY = "kmlabs.deletedProductIds";
    var pendingDeletedProductIds = [];
    (function loadPendingProductDeletes() {
      try {
        var raw = lsGet(DELETED_PRODUCTS_KEY);
        var list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return;
        pendingDeletedProductIds = list.filter(function (id) { return typeof id === "string" && id; });
      } catch (e) { pendingDeletedProductIds = []; }
    })();
  
    function persistPendingProductDeletes() {
      try {
        if (!pendingDeletedProductIds.length) lsRemove(DELETED_PRODUCTS_KEY);
        else lsSet(DELETED_PRODUCTS_KEY, JSON.stringify(pendingDeletedProductIds));
      } catch (e) { /* private mode: the in-memory list still covers this page */ }
    }
  
    function rememberDeletedProduct(id) {
      if (!id || pendingDeletedProductIds.indexOf(id) >= 0) return;
      pendingDeletedProductIds.push(id);
      persistPendingProductDeletes();
    }
  
    /* Drop ids the server no longer has. Ids it still has stay queued. */
    function ackDeletedProducts(remote) {
      if (!pendingDeletedProductIds.length || !remote) return;
      var present = {};
      (remote.products || []).forEach(function (p) { if (p && p.id) present[p.id] = true; });
      var next = pendingDeletedProductIds.filter(function (id) { return present[id]; });
      if (next.length === pendingDeletedProductIds.length) return;
      pendingDeletedProductIds = next;
      persistPendingProductDeletes();
    }
  
    function persistPendingDeletes() {
      try {
        if (!pendingDeletedIds.length) lsRemove(DELETED_IDS_KEY);
        else lsSet(DELETED_IDS_KEY, JSON.stringify(pendingDeletedIds));
      } catch (e) { /* private mode: the in-memory list still covers this page */ }
    }
  
    function rememberDeletedQuote(id) {
      if (!id || pendingDeletedIds.indexOf(id) >= 0) return;
      pendingDeletedIds.push(id);
      persistPendingDeletes();
    }
  
    function stripPendingDeletes(quotes) {
      if (!pendingDeletedIds.length || !Array.isArray(quotes)) return quotes;
      return quotes.filter(function (q) { return !q || pendingDeletedIds.indexOf(q.id) < 0; });
    }
  
    /* Drop ids the server no longer has. Ids it still has stay queued. */
    function ackDeletedQuotes(remote) {
      var quotes = remote && Array.isArray(remote.quotes) ? remote.quotes : null;
      if (!quotes) return;
      var present = {};
      quotes.forEach(function (q) { if (q && q.id) present[q.id] = true; });
      var next = pendingDeletedIds.filter(function (id) { return present[id]; });
      if (next.length === pendingDeletedIds.length) return;
      pendingDeletedIds = next;
      persistPendingDeletes();
    }
  
    function stripPendingProductDeletes(products) {
      if (!pendingDeletedProductIds.length || !Array.isArray(products)) return products;
      return products.filter(function (p) { return !p || pendingDeletedProductIds.indexOf(p.id) < 0; });
    }
  
    function adoptServerState(remote, opts) {
      if (!remote) return false;
      var incoming = normalizeState(remote).state;
      incoming.quotes = stripPendingDeletes(incoming.quotes);
      /* A product deleted here but still present on the server must not come back
         on the next pull while its delete is still queued. */
      incoming.products = stripPendingProductDeletes(incoming.products);
      var localDraft = stateHost.state && stateHost.state.current ? cloneQuote(stateHost.state.current) : null;
      var localRec = localDraft ? cloneQuote(quoteIn(stateHost.state.quotes, localDraft.id)) : null;
      var remoteRec = localDraft ? cloneQuote(quoteIn(incoming.quotes, localDraft.id)) : null;
      incoming.current = draftAfterAdopt(localDraft, localRec, remoteRec);
      incoming.tab = tabAfterSync(stateHost.state && stateHost.state.tab, incoming.tab, tabExists);
      /* The rate draft is this device's pending work. A pull never replaces it: a
         pull only lands when nothing is pending (`pullIsSafe`), so carrying it over
         keeps the figures being edited exactly as they were.
  
         `opts.keep` is the send path's request: the reply it is about to adopt
         carries the figures it published, which are the slot's stored ones, so the
         working copy has to win or the edit would visibly revert. */
      if (stateHost.state && stateHost.state.rateDraft) incoming.rateDraft = stateHost.state.rateDraft;
      var keep = opts && opts.keep ? opts.keep : null;
      stateHost.state = incoming;
      /* The page holds the shop's copy now. Writes wait for this flag, not for an
         attempt: a read that was dropped ("/api/state" lost while the dev server
         recompiled) leaves the working copy as the book the page booted with, so
         publishing it would replace the seeded copy's library and rates. */
      SYNC.adopted = true;
      /* Named from the reply, not the working copy: `keep` below puts a rate
         draft's figures back, and those are not what the server said. */
      rememberPullBase(incoming);
      if (keep) {
        if (keep.inputs) stateHost.state.inputs = keep.inputs;
        if (keep.products) stateHost.state.products = keep.products;
      }
      rememberOrderFormBase(stateHost.state.products);
      noteLibraryRead(stateHost.state.inputs, libraryRead);
      var movedNumbers = rehomeTestQuoteNumbers();
      rememberMissingProduction();
      writeStored(JSON.stringify(stateHost.state));
      syncInputs();
      renderTabBar();
      applyTab();
      writeSectionPath(stateHost.state.tab, "replace");
      renderQuote();
      renderOrders();
      render();
      if (movedNumbers) commit();
      /* The page has now adopted the shop's copy. Work that must not run before
         that (a boot-time upgrade of a local book) is handed back here, so a
         fresh page cannot push its starter book over the stored one. */
      /* Not after a refusal's pull: that adopt is immediately followed by putting
         this device's inputs back, and a boot upgrade that ran here would commit
         the reply's figures over the edit the retry is about to send. */
      if (typeof deps.onAdopted === "function" && !(opts && opts.deferAdopted)) deps.onAdopted(stateHost.state);
      return true;
    }
  
    /* True while a keystroke, an unsent save, or a focused field must not be
       replaced by a background pull. */
    function editorFocused() {
      if (typeof document === "undefined") return false;
      var el = document.activeElement;
      if (!el || !el.tagName) return false;
      var tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    }
  
    function localWriteBusy() {
      /* An open rate draft is unsaved work by definition: a pull would replace the
         edited rates with the stored ones and lose the edit, and with it the
         baseline a snapshot needs. */
      return !!(SYNC.pending || SYNC.pushing || editorFocused() || rateIsDirty() || SYNC.editGen !== SYNC.ackedGen);
    }
  
    /* A device holding an edit the server never accepted must not pull. Adopting
       the reply would replace its local copy with the server's older one, and
       after a reload the in-memory counters are equal again, so localWriteBusy()
       alone would not catch it. The durable dirty flag is what survives the
       reload, so pullIsSafe() takes it into account. */
    function holdingUnsavedWork() {
      return !pullIsSafe({
        dirty: SYNC.dirty,
        pending: SYNC.pending,
        pushing: SYNC.pushing,
        editing: editorFocused(),
        /* A pending rate draft is an edit the server has not accepted either, and
           a pull would replace the rates it is holding. */
        unacked: SYNC.editGen !== SYNC.ackedGen || rateIsDirty()
      });
    }
  
    function maybeApplyRemote() {
      if (!SYNC.remoteDirty || holdingUnsavedWork() || !SYNC.code) return;
      void syncPull();
    }
    async function syncPull(opts) {
      if (!SYNC.code) return false;
      opts = opts || {};
      var genAtStart = SYNC.editGen;
      try {
        var res = await fetch("/api/state", { headers: syncHeaders(), credentials: "same-origin", cache: "no-store" });
        SYNC.tried = true;
        if (!res.ok) {
          /* A pull never overwrites local data: it returns nothing instead. The
             classification still runs so an ended session sends the user back to
             the gate rather than leaving a banner that says the wrong thing. */
          handleSyncFailure(res.status);
          return false;
        }
        var data = await res.json();
        SYNC.online = true;
        SYNC.lastError = "";
        SYNC.lastSyncAt = stamp();
        /* A keystroke landed while this reply was in flight. Applying it would
           put the field back to the value from before that keystroke. Leave the
           revision alone so the next idle pull still notices the server moved. */
        if (!opts.force && (SYNC.editGen !== genAtStart || SYNC.pending || SYNC.pushing)) {
          SYNC.remoteDirty = true;
          renderSyncStatus();
          return false;
        }
        if (data && typeof data.revision === "number") SYNC.revision = data.revision;
        if (data && data.state) adoptServerState(data.state);
        SYNC.ackedGen = SYNC.editGen;
        SYNC.remoteDirty = false;
        /* A pull is skipped while a rate draft is open (`pullIsSafe`), so the figures
           being edited are never replaced by the stored ones. All that is left to do
           here is repaint the header, in case the slot library itself moved. */
        syncRateBar();
        renderSyncStatus();
        if (pendingDeletedIds.length) syncPush();
        /* A write queued while this page was unadopted (a failed first pull)
           goes now that the book it would publish is the shop's. */
        if (SYNC.pending) syncPush();
        return true;
      } catch (e) {
        /* A pull that cannot reach the server changes nothing on screen. */
        SYNC.tried = true;
        SYNC.online = false;
        SYNC.lastError = syncFailure(0, false).message;
        renderSyncStatus();
        return false;
      }
    }
  
    /* A failed sync is not one thing. A wrong code, an ended session, a busy
       server, and a dropped connection all need different handling, and getting
       it wrong loses the user's edits: the debounced push clears its queue before
       the request leaves, so a failure that is not put back is a silent data loss.
       syncFailure() decides; this applies the verdict in one place. */
    function handleSyncFailure(status) {
      var verdict = syncFailure(status, SYNC.editGen !== SYNC.ackedGen);
      SYNC.tried = true;
      SYNC.online = false;
      SYNC.lastError = verdict.message;
  
      if (verdict.keepsWrite) {
        /* The server did not take this write, so remember it. The flag is written
           through to localStorage: an unlock after a reload must still find it,
           otherwise the pull on the next boot would replace the edit with the
           server's older copy. */
        setDirty(true);
        SYNC.pending = true;
      }
  
      if (verdict.needsUnlock) {
        /* No retry is scheduled here. The code is about to be cleared, and every
           scheduled flush bails out without one; gateOpen() resumes from the
           durable flag instead of relying on this timer. */
        lockAfterExpiry();
      } else if (verdict.keepsWrite && SYNC.code && !syncTimer) {
        /* Still authenticated (offline, busy, server error), so retry shortly. */
        syncTimer = setTimeout(function () { void flushPush(); }, 350);
      }
  
      renderSyncStatus();
      return verdict;
    }
  
    /* The session ended while the page was open. Stop the pollers so they cannot
       quietly pull the server's copy over the edits this device is holding, then
       send the user back through the gate. The edit itself is already in
       localStorage and is flagged dirty; the gate only asks for the code again. */
    function lockAfterExpiry() {
      refreshStop();
      SYNC.code = "";
      SYNC.remoteDirty = false;
      gateError("The shop rejected this device. Unlock again so your changes can be saved.");
      gateShow();
    }
  
    /* Pushes the whole dataset. Coalesced so a burst of edits sends one request,
       and skipped entirely when no code is set (the app then stays local-only). */
    function syncPush() {
      if (!SYNC.code) return;
      SYNC.pending = true;
      /* Nothing may leave before this page's first pull has landed. Before it,
         the working copy may still be the starter book, and a write of that over
         the shop's copy is what replaced a seeded library. The pull flushes the
         queue once it has adopted. */
      if (SYNC.starting) return;
      /* No read has landed yet (the session arrived after boot, or the first one
         was dropped): start one rather than publish a book this page has never
         read. `tried` is not enough — a refused read is not a read. */
      if (!SYNC.adopted) { startWithPull(); return; }
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(function () { void flushPush(); }, 350);
    }
  
    /* Debounced push: one request at a time, coalescing a burst of edits. */
    async function flushPush() {
      if (!SYNC.code || SYNC.pushing || !SYNC.pending) return;
      /* Held until this page's first read lands: see syncPush(). */
      if (SYNC.starting) return;
      if (!SYNC.adopted) { startWithPull(); return; }
      SYNC.pending = false;
      SYNC.pushing = true;
      try {
        await sendState(false);
      } catch (e) {
        /* No response at all: keep the write queued so it retries. */
        handleSyncFailure(0);
      } finally {
        SYNC.pushing = false;
        if (SYNC.pending) void flushPush();
        else maybeApplyRemote();
      }
    }
  
    /* A debounced push is lost if the page goes away inside the debounce window,
       which would silently drop a save when the user reloads or closes the tab.
       fetch with keepalive survives navigation and still carries the code header,
       so the pending write is flushed on the way out without a second endpoint. */
    function syncFlushOnUnload() {
      if (!SYNC.code || !SYNC.pending) return;
      /* A page that is leaving before its first read has never seen the shop's
         copy, so its pending write is the book it booted with. Keep it local. */
      if (SYNC.starting || !SYNC.adopted) return;
      SYNC.pending = false;
      try {
        fetch("/api/state/write", {
          method: "POST",
          credentials: "same-origin",
          headers: syncHeaders(),
          body: JSON.stringify(Object.assign({}, stateHost.state, {
            products: productsForWrite(stateHost.state.products)
          }, {
            baseRevision: SYNC.revision === null ? 0 : SYNC.revision
          }, pendingDeletedIds.length
            ? { deletedQuoteIds: pendingDeletedIds.slice() } : {},
            pendingDeletedProductIds.length
            ? { deletedProductIds: pendingDeletedProductIds.slice() } : {},
            getDeletedRateSetIds().length
            ? { deletedRateSetIds: getDeletedRateSetIds().slice() } : {})),
          keepalive: true
        }).catch(function () { /* nothing useful to do during unload */ });
      } catch (e) { /* best effort */ }
    }
  
    /* Awaitable push: cancels the debounce and flushes immediately, so a caller can
       wait for the server's answer (notably the number it assigned). */
    /* Awaitable push: cancels the debounce and flushes a real request, returning the
       parsed server reply. It must not bail out on an in-flight push the way the
       debounced path does, or callers would resume before the server answered. */
    async function flushPushAwait() {
      if (!SYNC.code) return null;
      /* Same hold as syncPush(): a reply cannot be for a book this page has not
         read yet. A save is a press, so it waits for the read instead of leaving
         the write queued behind a caller that has already moved on. */
      if (SYNC.starting) return null;
      if (!SYNC.adopted) {
        await syncPull({ force: true });
        if (!SYNC.adopted || SYNC.starting) return null;
      }
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
      SYNC.pending = false;
      return sendState();
    }
  
    /* Copy numbers the server assigned onto the local records without replacing
       the fields the user has typed since this request left. */
    function applyServerNumbers(data) {
      var list = data && data.renumbered;
      if (!Array.isArray(list) || !list.length) return;
      var byId = {};
      list.forEach(function (r) { if (r && r.id) byId[r.id] = r.number; });
      (stateHost.state.quotes || []).forEach(function (q) {
        if (q && byId[q.id] != null) q.number = byId[q.id];
      });
      if (stateHost.state.current && byId[stateHost.state.current.id]) {
        stateHost.state.current.number = byId[stateHost.state.current.id];
      }
      if (qEls().qNumberText) setQuoteNumberDisplay(quoteDisplayNumber(ensureCurrentQuote()));
    }
  
    function absorbRemoteFilaments(remote) {
      var list = remote && remote.inputs && remote.inputs.filaments;
      if (!Array.isArray(list) || !list.length || !stateHost.state.inputs) return;
      var local = Array.isArray(stateHost.state.inputs.filaments) ? stateHost.state.inputs.filaments.slice() : [];
      var seen = {};
      local.forEach(function (f) { if (f && f.id) seen[f.id] = true; });
      var added = false;
      list.forEach(function (f) {
        if (f && f.id && !seen[f.id]) { local.push(f); seen[f.id] = true; added = true; }
      });
      if (!added) return;
      stateHost.state.inputs.filaments = local;
      syncFilamentLibrary();
    }
  
    function absorbRemotePrinters(remote) {
      var list = remote && remote.inputs && remote.inputs.printers;
      if (!Array.isArray(list) || !list.length || !stateHost.state.inputs) return;
      var local = Array.isArray(stateHost.state.inputs.printers) ? stateHost.state.inputs.printers.slice() : [];
      var seen = {};
      local.forEach(function (printer) { if (printer && printer.id) seen[printer.id] = true; });
      var added = false;
      list.forEach(function (printer) {
        if (printer && printer.id && !seen[printer.id]) { local.push(printer); seen[printer.id] = true; added = true; }
      });
      if (!added) return;
      stateHost.state.inputs.printers = local;
      syncPrinterLibrary();
    }
  
    /* A record's own save stamp in ms; 0 when it has none, so an unstamped copy
       never displaces a stamped one. */
    function savedAtMs(q) {
      var at = q && typeof q.savedAt === "string" ? Date.parse(q.savedAt) : NaN;
      return isFinite(at) ? at : 0;
    }
  
    /* A 409's retry is a second write, and it can fail on its own: offline, a 500,
       an ended session. Nothing is stored then, but the adopt above has already put
       the reply's older record back as the draft while `quotes` holds this page's
       newer one. A later Update quote builds its record from `current` and stamps
       it fresh, so the copy that lost the race goes in wearing a new time and the
       newer one is written over. The draft goes back whenever the reply's copy is
       the older of the two; a keystroke since the write left is newer by
       definition and is left alone. */
    function restoreLocalDraft(localDraft, sentGen) {
      if (!localDraft || SYNC.editGen !== sentGen) return false;
      var cur = stateHost.state.current;
      if (cur && cur.id !== localDraft.id) return false;
      if (savedAtMs(cur) >= savedAtMs(localDraft)) return false;
      stateHost.state.current = cloneQuote(localDraft);
      return true;
    }
  
    /* One place that performs the write and handles the conflict retry, shared by
       the debounced push and the awaitable one. */
    function rememberOrderFormBase(products) {
      (products || []).forEach(function (p) {
        if (p && p.id) orderFormBase[p.id] = p.showInOrderForm === true;
      });
    }
  
    /* The six keys a save sends as one whole list or map. Split by shape, because
       a 409 judges a list row by its id and a map entry by its key. */
    var SHARED_LIST_KEYS = ["categories", "texts", "rateSets", "adWeeks"];
    var SHARED_MAP_KEYS = ["customerNames", "customerAliases"];
    var SHARED_KEYS = SHARED_LIST_KEYS.concat(SHARED_MAP_KEYS);

    /* What the server last told this page, kept apart from the working copy a
       409 has to judge: "this page changed it" and "this page is behind" look the
       same in one list, and only the baseline tells them apart. Deep copied
       because products are mutated in place. Before the first pull there is no
       base, and then every entry counts as changed — the old behaviour, which is
       the safe direction for a page that has never seen the server. */
    function rememberPullBase(remote) {
      SYNC.baseProducts = JSON.parse(JSON.stringify((remote && remote.products) || []));
      SYNC.baseInputs = JSON.parse(JSON.stringify((remote && remote.inputs) || {}));
      /* The six shared keys a 409 must judge the same way as products. Captured
         from the same pull, deep copied because several are edited in place. */
      var shared = {};
      SHARED_KEYS.forEach(function (key) {
        if (!remote || remote[key] === undefined) return;
        shared[key] = JSON.parse(JSON.stringify(remote[key]));
      });
      SYNC.baseShared = shared;
    }

    /* Categories, print presets, rate sets, customer names and aliases, and ad
       weeks: the six keys a save sends as a whole list or map, so a retry that
       only adopted the reply would drop an entry this page added. */
    function captureShared(state) {
      var mine = {};
      SHARED_KEYS.forEach(function (key) {
        if (state && state[key] !== undefined) mine[key] = JSON.parse(JSON.stringify(state[key]));
      });
      return mine;
    }

    /* The retry for those six keys, by the rule products already use: an entry
       this page changed since its last pull goes back over the reply's, an entry
       it never touched stays the reply's, and an entry it removed since the pull
       stays removed, because none of these keys has a tombstone. A key this page
       never held is left as the reply sent it. */
    function restoreChangedShared(state, mine, base) {
      var m = mine || {};
      var b = base || {};
      SHARED_LIST_KEYS.forEach(function (key) {
        if (!Array.isArray(m[key])) return;
        var baseById = {};
        (Array.isArray(b[key]) ? b[key] : []).forEach(function (row) {
          if (row && row.id) baseById[row.id] = row;
        });
        var mineById = {};
        m[key].forEach(function (row) { if (row && row.id) mineById[row.id] = row; });
        var adopted = Array.isArray(state[key]) ? state[key] : [];
        var out = [];
        var placed = {};
        adopted.forEach(function (row) {
          if (!row || !row.id) { out.push(row); return; }
          placed[row.id] = true;
          if (!Object.prototype.hasOwnProperty.call(mineById, row.id)) {
            /* Gone from this page since its pull: the removal is its intent. */
            if (!Object.prototype.hasOwnProperty.call(baseById, row.id)) out.push(row);
            return;
          }
          out.push(
            changedSincePull(mineById[row.id], baseById[row.id]) ? mineById[row.id] : row,
          );
        });
        m[key].forEach(function (row) {
          if (!row || !row.id || placed[row.id]) return;
          if (!changedSincePull(row, baseById[row.id])) return;
          out.push(row);
        });
        state[key] = out;
      });
      SHARED_MAP_KEYS.forEach(function (key) {
        if (!m[key] || typeof m[key] !== "object" || Array.isArray(m[key])) return;
        var adopted = state[key] && typeof state[key] === "object" ? state[key] : {};
        var baseMap = b[key] && typeof b[key] === "object" ? b[key] : {};
        Object.keys(m[key]).forEach(function (k) {
          if (changedSincePull(m[key][k], baseMap[k])) adopted[k] = m[key][k];
        });
        Object.keys(baseMap).forEach(function (k) {
          if (!Object.prototype.hasOwnProperty.call(m[key], k)) delete adopted[k];
        });
        state[key] = adopted;
      });
    }
  
    function changedSincePull(now, base) {
      return JSON.stringify(now) !== JSON.stringify(base);
    }
  
    /* Copies products for a write and attaches the value this page read. The
       copy is only for the request: the base is not part of the product. */
    function productsForWrite(products) {
      return (products || []).map(function (p) {
        if (!p || !p.id) return p;
        var base = Object.prototype.hasOwnProperty.call(orderFormBase, p.id)
          ? orderFormBase[p.id] === true
          : p.showInOrderForm === true;
        return Object.assign({}, p, { showInOrderFormBase: base });
      });
    }
  
    /* The server may keep a Show on order form value this page did not have.
       Take that answer unless the box was toggled again while the request was
       already in flight. */
    function absorbOrderFormFlags(remote, sentProducts) {
      var sent = {};
      (sentProducts || []).forEach(function (p) {
        if (p && p.id) sent[p.id] = p.showInOrderForm === true;
      });
      var remoteById = {};
      ((remote && remote.products) || []).forEach(function (p) {
        if (p && p.id) remoteById[p.id] = p.showInOrderForm === true;
      });
      var changed = false;
      (stateHost.state.products || []).forEach(function (p) {
        if (!p || !p.id || !Object.prototype.hasOwnProperty.call(remoteById, p.id)) return;
        if (Object.prototype.hasOwnProperty.call(sent, p.id) && (p.showInOrderForm === true) !== sent[p.id]) return;
        if ((p.showInOrderForm === true) !== remoteById[p.id]) changed = true;
        p.showInOrderForm = remoteById[p.id];
        orderFormBase[p.id] = remoteById[p.id];
      });
      return changed;
    }
  
    /* The figures a write must publish. While a rate draft is open, the shared record
       keeps the OPEN SLOT'S STORED figures, and the working copy stays on this
       device. That is what makes `Update` mean something, and it needs no field
       handler to know about slots.
  
       Read from `stateHost.state.rateSets` rather than a draft snapshot: the server already
       holds those figures, so there is nothing to freeze and nothing that can go
       stale as more edits arrive.
  
       The open quote's own `current` is stripped by `writeState`, so this only has to
       cover `inputs` and `products`. */
    function stateForWrite() {
      var slot = stateHost.state.rateDraft ? openSlot() : null;
      if (!slot) return Object.assign({}, stateHost.state, { products: productsForWrite(stateHost.state.products) });
      return Object.assign({}, stateHost.state, {
        /* The slot's figures, over this device's library. `rateSetInputs` alone
           rebuilds the spool list from rates alone, so its rows carry no palette
           and every write made while a draft was open cleared the shop's colours. */
        inputs: inputsWithRateSet(stateHost.state.inputs, rateSetInputs(slot.inputs || {})),
        products: productsForWrite(productsWithRateSet(stateHost.state.products, slot.products || []))
      });
    }
  
    async function sendState(retried) {
      var sentGen = SYNC.editGen;
      var sentProducts = productsForWrite(stateHost.state.products);
      var body = stateForWrite();
      /* Whatever this page sends it has held, including rows it created itself. */
      noteLibraryRead(body.inputs, libraryRead);
      var res = await fetch("/api/state/write", {
        method: "POST",
        credentials: "same-origin",
        headers: syncHeaders(),
        body: JSON.stringify(Object.assign({}, body, {
          baseRevision: SYNC.revision === null ? 0 : SYNC.revision
        }, pendingDeletedIds.length ? { deletedQuoteIds: pendingDeletedIds.slice() } : {},
          pendingDeletedProductIds.length
            ? { deletedProductIds: pendingDeletedProductIds.slice() } : {},
          getDeletedRateSetIds().length
            ? { deletedRateSetIds: getDeletedRateSetIds().slice() } : {})),
        cache: "no-store"
      });
      SYNC.tried = true;
  
      /* Someone else saved between our pull and our push. Re-fetch the freshest
         stateHost.state (the 409 body can predate the other client's commit), merge our own
         records into it, and retry once, so neither side's save is lost. */
      if (res.status === 409 && !retried) {
        var mine = (stateHost.state.quotes || []).slice();
        /* A bill and a void are only ever added, and this page may have just
           written one. The reply cannot hold it, so the retry has to carry it,
           or the press is lost while its note still says it landed. */
        var mineInvoices = (stateHost.state.invoices || []).slice();
        var mineVoids = (stateHost.state.voidedInvoices || []).slice();
        var mineCurrent = stateHost.state.current;
        var mineProducts = stateHost.state.products;
        var mineInputs = stateHost.state.inputs;
        var mineInventory = stateHost.state.inventory;
        /* Taken before the adopt below, which records the server's rows as read:
           the retry has to ask what this page had read BEFORE the conflict. */
        var readBefore = {
          spools: Object.assign({}, libraryRead.spools),
          colors: Object.assign({}, libraryRead.colors),
          printers: Object.assign({}, libraryRead.printers)
        };
        /* The copy this page last took from the server, read before the reply
           below becomes the new one: the baseline a 409 compares against is the
           last pull this page saw, not the reply that refused it. */
        var baseProducts = Array.isArray(SYNC.baseProducts) ? SYNC.baseProducts : [];
        var baseInputs = SYNC.baseInputs && typeof SYNC.baseInputs === "object" ? SYNC.baseInputs : {};
        /* The same baseline for the six shared keys, read before the adopt below
           becomes the new one. */
        var baseShared = SYNC.baseShared && typeof SYNC.baseShared === "object" ? SYNC.baseShared : {};
        /* What this page holds for those keys now, before the adopt replaces them. */
        var mineShared = captureShared(stateHost.state);
        /* Names this device has, so a rename made here is not undone by the retry:
           the reply carries the stored names, which are the ones this page changed. */
        var mineRateNames = {};
        rateSetsList().forEach(function (s) {
          if (s && s.id) mineRateNames[s.id] = typeof s.name === "string" ? s.name : "";
        });
        var toggledOrderForm = {};
        (mineProducts || []).forEach(function (p) {
          if (!p || !p.id) return;
          var base = Object.prototype.hasOwnProperty.call(orderFormBase, p.id)
            ? orderFormBase[p.id] === true
            : p.showInOrderForm === true;
          if ((p.showInOrderForm === true) !== base) toggledOrderForm[p.id] = p.showInOrderForm === true;
        });
        /* Still this device's after the refusal: a draft typed since the request
           left, or one whose field is still focused. Products and inputs below do
           not need this test — the refused write is theirs either way. */
        var draftIsLocal = SYNC.editGen !== sentGen || editorFocused();
        var fresh = await fetch("/api/state", { headers: syncHeaders(), credentials: "same-origin", cache: "no-store" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; });
        if (fresh && fresh.state) {
          adoptServerState(fresh.state, { deferAdopted: true });
          SYNC.revision = typeof fresh.revision === "number" ? fresh.revision : 0;
        } else {
          SYNC.revision = 0;
        }
        /* Back after the adopt, which replaced both lists with the reply's. A void
           goes in first: it frees its quote, so the replacement this page issued
           beside it is not read as a twin. */
        stateHost.state.voidedInvoices = mergeVoidedInvoices(stateHost.state.voidedInvoices, mineVoids);
        /* A quote the reply already bills live is not billed twice. This page's
           twin would be refused again, so it is dropped and the stored bill is
           adopted; the rebuilt list is what the press's note reads. */
        var twins = twinInvoiceIds(
          stateHost.state.invoices,
          mineInvoices,
          stateHost.state.voidedInvoices,
        );
        stateHost.state.invoices = mergeInvoices(
          stateHost.state.invoices,
          twins.length
            ? mineInvoices.filter(function (inv) { return twins.indexOf(inv.id) < 0; })
            : mineInvoices,
        );
        /* Categories, print presets, rate sets, customer names and aliases, and
           ad weeks: this page's own entries go back, by the products rule. */
        restoreChangedShared(stateHost.state, mineShared, baseShared);
        /* The ticks this page means to remove: a reverse the stored ledger does not
           hold is the untick in this write, and it travels with the quote below. */
        var reversedKeys = unsentReverseKeys(mineInventory, stateHost.state.inventory);
        var have = {};
        var adoptedById = {};
        var readdedQuoteIds = [];
        (stateHost.state.quotes || []).forEach(function (q) {
          if (!q || !q.id) return;
          have[q.id] = true;
          adoptedById[q.id] = q;
        });
        mine.forEach(function (q) {
          if (!q || pendingDeletedIds.indexOf(q.id) >= 0) return;
          if (!have[q.id]) { stateHost.state.quotes.push(q); have[q.id] = true; readdedQuoteIds.push(q.id); return; }
          /* The reply has this record, but this device's copy can be the newer
             one: `saveQuote` stamps `savedAt` on the record it builds, so a later
             stamp is the save the refused write carried. Keeping the reply's copy
             instead is how a payment row added here went missing on the retry.
             Same device-clock trust as a line's `costSnapshot.at`. A record this
             device never saved carries the stamp the reply already had, so the
             reply's copy stays. */
          var adopted = adoptedById[q.id];
          if (!adopted || savedAtMs(q) <= savedAtMs(adopted)) return;
          /* A tick another page wrote is not this page's to erase: this copy
             predates it, and saving the record without it would leave the tick's
             consume on the ledger — weight gone with no tick to explain it. The
             tick goes only when the write carries its reverse. */
          q.completedPrints = keepUnreversedTicks(adopted.completedPrints, q.completedPrints, reversedKeys[q.id]);
          /* A kept tick keeps the stamp it was ticked with; this page's stamp wins for
             the keys it holds, and a key the merge dropped keeps no stamp. */
          q.printsAt = normalizePrintStamps(
            Object.assign({}, adopted.printsAt, q.printsAt),
            q.completedPrints,
          );
          var at = stateHost.state.quotes.indexOf(adopted);
          if (at >= 0) stateHost.state.quotes[at] = q;
        });
        /* Stock movements ride the same rule as the quotes. Receive and Adjust are
           this page's own weighings and always go back; a tick goes back with the
           record that still shows it, an untick with the reverse the stored ledger
           does not hold. The map built here is what tells the first kind apart:
           every quote the retry sends, with the keys its record still shows
           ticked, and a quote with none is in it too — the skip pairing has to see
           that a key is gone, not that the map is missing. Not gated on `dirty`: the
           rejected write is lost whether or not anything was typed since. */
        var tickedByQuote = {};
        (stateHost.state.quotes || []).forEach(function (q) {
          if (!q || !q.id) return;
          var keysForQuote = tickedByQuote[q.id] || (tickedByQuote[q.id] = {});
          normalizeCompletedPrints(q.completedPrints).forEach(function (key) { keysForQuote[key] = true; });
        });
        var carriedInventory = carryUnsentInventory(mineInventory, stateHost.state.inventory, readdedQuoteIds, tickedByQuote);
        stateHost.state.inventory = carriedInventory.inventory;
        reportLostInventory(carriedInventory.lost);
        /* keep the draft pointing at our own record, so its number is reported */
        if (mineCurrent && !findRecord(stateHost.state.current && stateHost.state.current.id)) {
          var ours = mine.filter(function (q) { return q.id === (mineCurrent && mineCurrent.id); })[0];
          if (ours) stateHost.state.current = normalizeQuote(JSON.parse(JSON.stringify(ours)));
        }
        /* The rejected write is the user's whether or not a keystroke arrived
           after it left: it was refused, so none of it is stored yet. Only the
           entries this page actually changed are, though — a page holding unsaved
           work does not pull (`pullIsSafe`), so the rest of its copy is older than
           the reply, and putting the whole list back is how a save that only meant
           to record a quote reverted the product the reply carried. Products the
           server has and this page never saw stay in, so the retry does not drop
           them from the screen: the server re-imposes them anyway, and hiding them
           here would make them look deleted until the reply arrived. */
        if (Array.isArray(mineProducts)) {
          var baseById = {};
          baseProducts.forEach(function (p) {
            if (p && p.id) baseById[p.id] = p;
          });
          var mineById = {};
          mineProducts.forEach(function (p) { if (p && p.id) mineById[p.id] = p; });
          var adoptedProducts = Array.isArray(stateHost.state.products) ? stateHost.state.products : [];
          var serverOrderForm = {};
          adoptedProducts.forEach(function (p) {
            if (p && p.id) serverOrderForm[p.id] = p.showInOrderForm === true;
          });
          var mergedProducts = [];
          var placed = {};
          adoptedProducts.forEach(function (p) {
            if (!p || !p.id) { mergedProducts.push(p); return; }
            placed[p.id] = true;
            var mineP = pendingDeletedProductIds.indexOf(p.id) >= 0 ? null : mineById[p.id];
            mergedProducts.push(mineP && changedSincePull(mineP, baseById[p.id]) ? mineP : p);
          });
          /* A product this page made, or one the reply never had and this page did
             not delete. */
          mineProducts.forEach(function (p) {
            if (!p || !p.id || placed[p.id]) return;
            if (pendingDeletedProductIds.indexOf(p.id) >= 0) return;
            if (!changedSincePull(p, baseById[p.id])) return;
            mergedProducts.push(p);
          });
          mergedProducts.forEach(function (p) {
            if (!p || !p.id || !Object.prototype.hasOwnProperty.call(serverOrderForm, p.id)) return;
            p.showInOrderForm = Object.prototype.hasOwnProperty.call(toggledOrderForm, p.id)
              ? toggledOrderForm[p.id]
              : serverOrderForm[p.id];
          });
          stateHost.state.products = mergedProducts;
        }
        /* One value per key, so the same rule applies per key. */
        var serverInputs = stateHost.state.inputs || {};
        var mergedInputs = Object.assign({}, serverInputs);
        Object.keys(mineInputs || {}).forEach(function (k) {
          if (changedSincePull(mineInputs[k], baseInputs[k])) mergedInputs[k] = mineInputs[k];
        });
        /* Whatever of the library this page keeps still gets back the rows the
           server holds that this page never read: a spool, color or printer
           another device added. A row this page read and removed stays removed. */
        var keptLibrary = keepUnreadLibraryRows(mergedInputs, serverInputs, readBefore);
        stateHost.state.inputs = keptLibrary.inputs;
        if (keptLibrary.added) {
          syncFilamentLibrary();
          syncPrinterLibrary();
        }
        /* The draft is a local object the reply cannot describe; restoring it
           unconditionally made the adopt paint over a settled draft and commit
           again, which is how a quiet page started writing. */
        if (draftIsLocal) stateHost.state.current = mineCurrent;
        /* A rename is this device's own edit and the reply cannot know about it, so
           the local name is put back over whatever the stored slot is called. */
        if (Array.isArray(stateHost.state.rateSets)) {
          stateHost.state.rateSets = stateHost.state.rateSets.map(function (s) {
            if (!s || !s.id || !Object.prototype.hasOwnProperty.call(mineRateNames, s.id)) return s;
            return Object.assign({}, s, { name: mineRateNames[s.id] });
          });
        }
        writeStored(JSON.stringify(stateHost.state));
        /* A dropped twin leaves fewer rows than the press painted, so the panel's
           snapshot is rebuilt now rather than at the next press. */
        if (deps.renderInvoices) deps.renderInvoices();
        renderQuote();
        renderOrders();
        render();
        /* The retry landed or it did not. If it did not, this page keeps its own
           draft, exactly as when the first write was refused: the merge above put
           the newer record in `quotes`, and the editor must agree with it. */
        var landed = null;
        var retryError = null;
        try {
          landed = await sendState(true);
        } catch (err) {
          retryError = err;
        }
        if (!landed && restoreLocalDraft(mineCurrent, sentGen)) {
          writeStored(JSON.stringify(stateHost.state));
          renderQuote();
          render();
        }
        if (retryError) throw retryError;
        return landed;
      }
  
      if (!res.ok) {
        /* A 401 here is not "wrong code on this device": that was settled at the
           gate. Mid-session it means the session ended, and this write was never
           saved, so the queue is put back by handleSyncFailure(). */
        handleSyncFailure(res.status);
        return null;
      }
  
      var data = await res.json();
      /* Compared before the adopt replaces the working copy: a reply whose money
         differs from what this page sent is a ledger the store refused. */
      var refusedPayments = refusedPaymentWrites(body.quotes, data && data.state && data.state.quotes);
      ackDeletedQuotes(data && data.state);
      ackDeletedProducts(data && data.state);
      SYNC.online = true;
      SYNC.lastError = "";
      SYNC.lastSyncAt = stamp();
      if (typeof data.revision === "number") SYNC.revision = data.revision;
      /* The response is the snapshot from when this request left. Keystrokes
         since then are newer and must stay on screen. */
      if (SYNC.editGen !== sentGen) {
        applyServerNumbers(data);
        absorbRemoteFilaments(data && data.state);
        absorbRemotePrinters(data && data.state);
        if (absorbOrderFormFlags(data && data.state, sentProducts)) render();
        writeStored(JSON.stringify(stateHost.state));
        /* Newer keystrokes exist that this response does not contain, so the
           device is still holding unsaved work. Their own save() already queued
           the next push and the dirty flag stays set until that one lands. */
      } else {
        /* The reply carries the figures this write published. While a rate draft is
           open those are the slot's stored figures, not the ones being edited, so the
           working copy must be back in place BEFORE anything renders. Restoring it
           after `adoptServerState` was too late: that function repaints, so the field
           briefly took the server's value and then the pending edit looked lost. */
        var editingInputs = stateHost.state.rateDraft ? stateHost.state.inputs : null;
        var editingProducts = stateHost.state.rateDraft ? stateHost.state.products : null;
        var editingDraft = stateHost.state.rateDraft;
        if (data && data.state) adoptServerState(data.state, {
          keep: editingDraft ? { inputs: editingInputs, products: editingProducts } : null
        });
        if (editingDraft) {
          stateHost.state.rateDraft = editingDraft;
          stateHost.state.inputs = editingInputs;
          stateHost.state.products = editingProducts;
          /* The pull repainted from the reply, so the fields have to be told the
             pending figures again. */
          syncInputs();
          syncFilamentLibrary();
          syncPrinterLibrary();
          render();
        }
        SYNC.ackedGen = sentGen;
        /* The server accepted exactly what is on screen, so nothing is unsaved. */
        setDirty(false);
      }
  
      /* name the number the server chose, when it differs from what was on screen */
      if (Array.isArray(data.renumbered) && data.renumbered.length) {
        var cur = stateHost.state.current;
        var mine2 = cur && data.renumbered.filter(function (r) { return r.id === cur.id; })[0];
        if (mine2) toast("Saved as " + mine2.number);
      }
      /* Last, so a refused payment is the sentence left on screen. */
      reportRefusedPayments(refusedPayments);
      renderSyncStatus();
      return data;
    }
  
    function commit(mutate) {
      if (typeof mutate === "function") mutate(stateHost.state);
      SYNC.editGen++;
      writeStored(JSON.stringify(stateHost.state));
      /* Local stateHost.state now differs from whatever the server last accepted. */
      setDirty(true);
      syncPush();
    }
  

  function installUnloadListeners(win, doc) {
    win = win || (typeof window !== "undefined" ? window : null);
    doc = doc || (typeof document !== "undefined" ? document : null);
    if (!win || !doc) return;
    win.addEventListener("pagehide", syncFlushOnUnload);
    win.addEventListener("beforeunload", syncFlushOnUnload);
    doc.addEventListener("visibilitychange", function () {
      if (doc.visibilityState === "hidden") syncFlushOnUnload();
    });
  }

  return {
    SYNC: SYNC,
    syncInit: syncInit,
    applySyncCode: applySyncCode,
    syncHeaders: syncHeaders,
    setDirty: setDirty,
    readDirty: readDirty,
    renderSyncStatus: renderSyncStatus,
    rememberDeletedProduct: rememberDeletedProduct,
    rememberDeletedQuote: rememberDeletedQuote,
    ackDeletedProducts: ackDeletedProducts,
    ackDeletedQuotes: ackDeletedQuotes,
    adoptServerState: adoptServerState,
    editorFocused: editorFocused,
    localWriteBusy: localWriteBusy,
    holdingUnsavedWork: holdingUnsavedWork,
    maybeApplyRemote: maybeApplyRemote,
    syncPull: syncPull,
    handleSyncFailure: handleSyncFailure,
    lockAfterExpiry: lockAfterExpiry,
    syncPush: syncPush,
    flushPush: flushPush,
    syncFlushOnUnload: syncFlushOnUnload,
    flushPushAwait: flushPushAwait,
    rememberOrderFormBase: rememberOrderFormBase,
    productsForWrite: productsForWrite,
    stateForWrite: stateForWrite,
    sendState: sendState,
    commit: commit,
    installUnloadListeners: installUnloadListeners,
    get pendingDeletedIds() {
      return pendingDeletedIds;
    },
    get pendingDeletedProductIds() {
      return pendingDeletedProductIds;
    },
  };
}
