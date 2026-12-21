/* Bar tracker, practice version. Records orders. Takes no money.
   Everything is kept on this device (browser storage). Nothing is sent anywhere.
   Counting rules are in calc.js. */
(function () {
  "use strict";

  var C = window.BarCalc;
  var KEY = "party-setup-bar-v1";
  var app = document.getElementById("app");
  var state = null;
  var ui = {
    view: "home", draft: null, kind: null, pick: null, open: null, voiding: null,
    filter: "all", tab: "start", err: "", confirm: "", last: null, unlock: false
  };
  var dict = null, micFor = null;

  /* ---------- practice data ---------- */

  function liquor(id, name, shot, btl, shotPrice, bottlePrice, note, shotOz) {
    return { id: id, name: name, kind: "liquor", shot: shot, btl: btl, shotPrice: shotPrice, shotOz: shotOz || 2, bottlePrice: bottlePrice, note: note || "" };
  }

  /* Names and bottle prices are from the R.S.V.P. bar menu.
     The counts are pretend. Set prices: house liquor shot $10, named liquor shot $15, mixed drink $15.
     Every shot is 2 oz and a mixed drink is 1.5 oz. Sparkling wine is sold by the bottle only. */
  function practiceItems() {
    return [
      liquor("house", "House tequila", 6, 0, 10, null, "Brand not chosen yet"),
      liquor("dj-repo", "Don Julio Reposado", 2, 8, 15, 180),
      liquor("dj-1942", "Don Julio 1942", 0, 3, 15, 400),
      liquor("casa-blanco", "Casamigos Blanco", 0, 4, 15, 160),
      liquor("henny", "Hennessy", 3, 6, 15, 140),
      liquor("vsop", "Hennessy VSOP", 0, 4, 15, 180),
      liquor("dusse", "D'Ussé", 0, 3, 15, 180),
      liquor("titos", "Tito's", 2, 2, 15, 100),
      liquor("wray", "Wray & Nephew", 2, 2, 15, 100),
      liquor("moet", "Moët Rosé", 0, 4, null, 200),
      liquor("belaire", "Belaire", 0, 3, null, 100),
      liquor("ace", "Ace of Spades", 0, 2, null, 550),
      { id: "cran", name: "Cranberry juice", kind: "chaser", units: 12 },
      { id: "pine", name: "Pineapple juice", kind: "chaser", units: 12 },
      { id: "oj", name: "Orange juice", kind: "chaser", units: 12 },
      { id: "pepsi", name: "Pepsi", kind: "chaser", units: 12 },
      { id: "redbull", name: "Red Bull", kind: "extra", units: 48, price: 10 },
      { id: "water", name: "Water", kind: "extra", units: 48, price: 3 }
    ];
  }

  function defaults(withOrders) {
    var s = {
      v: 3, party: "Practice night", look: "night", who: "Sav", people: ["Sav"],
      prices: { mixed: 15, chaser: 5 },
      items: practiceItems(), orders: [], count: {}, slipsUsed: 0, log: [], nextNo: 1, pretend: false
    };
    if (withOrders) pretendOrders(s);
    return s;
  }

  function pretendOrders(s) {
    var now = Date.now(), n = 0;
    function add(minsAgo, lines, extra) {
      var o = { no: s.nextNo++, t: now - minsAgo * 60000, who: s.who, lines: lines, pay: "paid", changed: null, freeFor: "", late: false, slip: null, void: null, pretend: true };
      for (var k in extra || {}) o[k] = extra[k];
      s.orders.push(o); n++;
    }
    add(58, [{ type: "shot", item: "house", qty: 2, dbl: false }]);
    add(51, [{ type: "shot", item: "house", qty: 1, dbl: true }, { type: "extra", item: "redbull", qty: 1 }]);
    add(44, [{ type: "mixed", item: "henny", chaser: "cran", qty: 1 }]);
    add(37, [{ type: "bottle", item: "dj-repo", qty: 1 }], { pay: "package", pkgName: "Practice table" });
    add(29, [{ type: "extra", item: "redbull", qty: 4 }], { changed: 30 });
    add(21, [{ type: "bottle", item: "belaire", qty: 1 }], { pay: "free", freeFor: "Practice guest" });
    add(9, [{ type: "shot", item: "house", qty: 3, dbl: false }], { late: true, slip: 2 });
    s.slipsUsed = 2;
    s.count.house = { full: 5, q: 0 };
    s.pretend = true;
  }

  /* ---------- storage ---------- */

  function loadLocal() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      return migrate(s);
    } catch (e) { return null; }
  }

  /* Bring a saved night up to the current prices and sizes. Returns null if it is not a saved night.
     Versions 1 and 2 were saved before every shot became 2 oz and named liquors became $15.
     A shot price somebody typed in themselves (anything but the old $10 or empty) is left alone. */
  var NAMED = ["dj-repo", "dj-1942", "casa-blanco", "henny", "vsop", "dusse", "titos", "wray"];
  function migrate(s) {
    if (!s || !Array.isArray(s.items) || !Array.isArray(s.orders) || (s.v !== 1 && s.v !== 2 && s.v !== 3)) return null;
    if (s.v < 3) {
      s.items.forEach(function (a) {
        if (a.kind !== "liquor") return;
        a.shotOz = 2;
        if (NAMED.indexOf(a.id) >= 0 && (a.shotPrice == null || a.shotPrice === 10)) a.shotPrice = 15;
      });
      if (s.pretend && s.count && s.count.house && s.count.house.full === 5 && s.count.house.q === 1) s.count.house.q = 0;
      if (!Array.isArray(s.log)) s.log = [];
      s.log.unshift({ t: Date.now(), who: "Tracker", text: "updated to the set prices: house shot $10, named liquor shot $15, mixed drink $15; every shot 2 oz, mixed drink 1.5 oz" });
      s.v = 3;
    }
    return s;
  }

  var storageOk = true;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) { storageOk = false; }
  }

  /* ---------- small helpers ---------- */

  function h(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) {
    if (n == null) return "not set";
    var neg = n < 0, a = Math.abs(n);
    return (neg ? "-$" : "$") + (a % 1 ? a.toFixed(2) : String(a)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function clock(t) {
    try { return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
    catch (e) { return ""; }
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function byKind(kind) { return state.items.filter(function (i) { return i.kind === kind; }); }
  function it(id) { return C.item(state, id); }
  function log(text) {
    state.log.unshift({ t: Date.now(), who: state.who, text: text });
    if (state.log.length > 200) state.log.length = 200;
  }
  function quarters(q) {
    var whole = Math.floor(q / 4), r = q % 4, frac = ["", "¼", "½", "¾"][r];
    return ((whole ? whole : "") + frac) || "0";
  }

  /* src is the night the line belongs to: tonight (the default) or a saved night. */
  function lineText(l, src) {
    src = src || state;
    var a = C.item(src, l.item), name = a ? a.name : "(removed item)";
    if (l.type === "shot") return l.qty + " × " + (l.dbl ? "Double shot" : "Shot") + " · " + name;
    if (l.type === "mixed") { var c = C.item(src, l.chaser); return l.qty + " × Mixed drink · " + name + " + " + (c ? c.name : "chaser"); }
    if (l.type === "bottle") return l.qty + " × Bottle · " + name;
    if (l.type === "chaser") return l.qty + " × Chaser · " + name;
    return l.qty + " × " + name;
  }

  /* What the open order is already using, so the stock shown is honest. */
  function draftUse() {
    var u = { oz: {}, btl: {}, units: {} };
    if (!ui.draft) return u;
    ui.draft.lines.forEach(function (l) {
      if (l.type === "shot" || l.type === "mixed") u.oz[l.item] = (u.oz[l.item] || 0) + C.lineOz(state, l);
      if (l.type === "bottle") u.btl[l.item] = (u.btl[l.item] || 0) + l.qty;
      if (l.type === "extra" || l.type === "chaser") u.units[l.item] = (u.units[l.item] || 0) + l.qty;
    });
    return u;
  }
  function ozLeft(id) { return C.shotPile(state, id).should - (draftUse().oz[id] || 0); }
  function bottlesLeft(id) { return C.bottlePile(state, id).should - (draftUse().btl[id] || 0); }
  function unitsLeft(id) {
    var p = C.unitPile(state, id);
    return p.tracked ? p.should - (draftUse().units[id] || 0) : null;
  }

  /* ---------- screens ---------- */

  function header() {
    return '<header class="top">' +
      '<div class="brand"><span class="brand-name">Bar tracker</span>' +
      '<span class="brand-sub">' + h(state.party) + " · records orders, takes no money</span></div>" +
      '<button class="who" data-act="tab" data-tab="people" aria-label="Change who is entering orders">' +
      '<span class="who-label">Entering</span><span class="who-name">' + h(state.who) + "</span></button>" +
      "</header>";
  }

  function nav() {
    var tabs = [["home", "Orders"], ["history", "History"], ["numbers", "Numbers"], ["stock", "Stock"]];
    return '<nav class="nav" aria-label="Sections">' + tabs.map(function (t) {
      return '<button data-act="go" data-view="' + t[0] + '"' + (ui.view === t[0] ? ' aria-current="page"' : "") + ">" + t[1] + "</button>";
    }).join("") + "</nav>";
  }

  function ticket(o, openable) {
    var locked = C.orderLocked(state, o), charged = C.orderCharged(state, o);
    var price;
    if (o.pay === "free") price = '<span class="tag tag-free">Promo</span><span class="t-sub">for ' + h(o.freeFor) + "</span>";
    else if (o.pay === "package") price = '<span class="tag tag-pack">Package</span><span class="t-sub">' + (o.pkgName ? h(o.pkgName) : "name not entered") + "</span>";
    else if (o.changed != null) price = '<span class="t-price">' + money(charged) + '</span><span class="t-sub">changed from ' + money(locked) + "</span>";
    else price = '<span class="t-price">' + money(charged) + "</span>";
    var flags = (o.late ? '<span class="tag tag-late">Late · slip ' + h(o.slip) + "</span>" : "") +
      (o.pretend ? '<span class="tag">Pretend</span>' : "");
    var body = '<span class="t-no"><small>Order</small>' + o.no + "</span>" +
      '<span class="t-body"><span class="t-lines">' + o.lines.map(function (l) { return "<span>" + h(lineText(l)) + "</span>"; }).join("") + "</span>" +
      '<span class="t-meta">' + h(clock(o.t)) + " · " + h(o.who) + flags + "</span>" +
      (o.void ? '<span class="t-void">Crossed out: ' + h(o.void.reason) + " (" + h(o.void.who) + ")</span>" : "") + "</span>" +
      '<span class="t-right">' + price + "</span>";
    var cls = "ticket" + (o.void ? " is-void" : "");
    if (!openable) return '<div class="' + cls + '">' + body + "</div>";
    var out = '<button class="' + cls + '" data-act="open" data-no="' + o.no + '" aria-expanded="' + (ui.open === o.no) + '">' + body + "</button>";
    if (ui.open === o.no) {
      out += '<div class="t-actions">';
      if (o.void) out += '<button class="btn btn-quiet" data-act="unvoid" data-no="' + o.no + '">Put this order back</button>';
      else if (ui.voiding === o.no) {
        out += '<p class="hint">Why is it being crossed out?</p><div class="chips">' +
          ["Wrong item", "Entered twice", "Guest changed their mind", "Practice tap"].map(function (r) {
            return '<button class="chip" data-act="void" data-no="' + o.no + '" data-reason="' + h(r) + '">' + h(r) + "</button>";
          }).join("") + "</div>";
      } else out += '<button class="btn btn-quiet" data-act="voiding" data-no="' + o.no + '">Cross out this order (mistake)</button>';
      out += "</div>";
    }
    return out;
  }

  function viewHome() {
    var t = C.totals(state);
    var last = state.orders.slice(-3).reverse();
    return '<section class="home">' +
      (ui.update ? '<div class="banner"><p><strong>A newer version is ready.</strong> Your orders stay as they are.</p><button class="btn btn-quiet" data-act="update">Update now</button></div>' : "") +
      (state.pretend ? '<div class="banner"><p><strong>Practice night.</strong> The stock and the ' + state.orders.filter(function (o) { return o.pretend; }).length +
        ' starter orders are pretend, so you can see how it reads.</p><button class="btn btn-quiet" data-act="clean">Start clean</button></div>' : "") +
      '<button class="big" data-act="new"><span>New order</span></button>' +
      '<button class="btn btn-wide" data-act="newlate">Enter a late order from a paper slip</button>' +
      '<div class="strip"><div><b>' + t.orders + "</b><span>" + (t.orders === 1 ? "order" : "orders") + " recorded</span></div>" +
      "<div><b>" + money(t.taken) + "</b><span>bar should have taken</span></div></div>" +
      (last.length ? '<h2 class="h">Last orders</h2><div class="rail">' + last.map(function (o) { return ticket(o, false); }).join("") + "</div>"
        : '<p class="empty">No orders yet. Tap New order when the first one comes in.</p>') +
      verLine() + "</section>";
  }

  function flowBar(title, back) {
    return '<div class="flow"><button class="btn btn-quiet" data-act="' + back + '">Back</button>' +
      '<h1 class="flow-title">' + title + "</h1>" +
      '<button class="btn btn-quiet" data-act="cancel">Cancel order</button></div>';
  }

  function viewKind() {
    var kinds = [["bottle", "Bottles", "A whole bottle to a table"], ["shot", "Shots", "Single or double"],
      ["mixed", "Mixed drinks", "Liquor and a chaser"], ["extra", "Extras", "Red Bull, chaser, water"]];
    return flowBar(ui.draft.late ? "Late order: what was it?" : "What is the order?", ui.draft.lines.length ? "review" : "cancel") +
      '<div class="tiles tiles-4">' + kinds.map(function (k) {
        return '<button class="tile tile-kind" data-act="kind" data-kind="' + k[0] + '"><span class="tile-name">' + k[1] + '</span><span class="tile-sub">' + k[2] + "</span></button>";
      }).join("") + "</div>";
  }

  function viewItem() {
    var k = ui.kind, tiles = [], title = { bottle: "Which bottle?", shot: "Which liquor?", mixed: "Which liquor?", extra: "Which extra?" }[k];
    if (k === "extra") {
      byKind("extra").forEach(function (a) {
        var left = unitsLeft(a.id), off = a.price == null || (left != null && left <= 0);
        tiles.push(tile(a.id, "extra", a.name, a.price == null ? "No price yet" : money(a.price), left == null ? "" : left + " left", off));
      });
      byKind("chaser").forEach(function (a) {
        var left = unitsLeft(a.id), off = left != null && left <= 0;
        tiles.push(tile(a.id, "chaser", "Chaser · " + a.name, money(state.prices.chaser), left == null ? "" : left + " left", off));
      });
    } else {
      byKind("liquor").forEach(function (a) {
        if (k === "bottle") {
          if (!a.btl) return;
          var bl = bottlesLeft(a.id);
          tiles.push(tile(a.id, "bottle", a.name, a.bottlePrice == null ? "No price yet" : money(a.bottlePrice), plural(Math.max(bl, 0), "bottle", "bottles") + " left", bl <= 0 || a.bottlePrice == null));
        } else {
          if (!a.shot) return;
          var size = k === "shot" ? C.shotOz(a) : C.MIXED_OZ, pl = C.serves(Math.max(ozLeft(a.id), 0), size);
          var price = k === "shot" ? (a.shotPrice == null ? "No shot price yet" : money(a.shotPrice) + " · " + C.ozNum(size) + " oz") : money(state.prices.mixed) + " · " + C.ozNum(size) + " oz";
          var off = pl <= 0 || (k === "shot" && a.shotPrice == null);
          tiles.push(tile(a.id, k, a.name, price, (k === "shot" ? plural(pl, "shot", "shots") : plural(pl, "drink", "drinks")) + " left", off, a.note));
        }
      });
    }
    var note = k === "shot" ? '<p class="hint">A guest who just asks for a shot gets the house tequila. A liquor with no shot price cannot be ordered until the price is set in Stock.</p>' : "";
    return flowBar(title, "tokind") + (tiles.length ? '<div class="tiles">' + tiles.join("") + "</div>" : '<p class="empty">Nothing in stock for this. Add it in Stock.</p>') + note;
  }

  function tile(id, type, name, price, left, off, note) {
    return '<button class="tile' + (off ? " is-off" : "") + '" data-act="item" data-id="' + h(id) + '" data-type="' + type + '"' + (off ? ' aria-disabled="true"' : "") + ">" +
      '<span class="tile-name">' + h(name) + "</span>" + (note ? '<span class="tile-note">' + h(note) + "</span>" : "") +
      '<span class="tile-row"><span class="tile-price">' + h(price) + '</span><span class="tile-left">' + h(left) + "</span></span></button>";
  }

  function viewChaser() {
    var a = it(ui.pick);
    return flowBar("Which chaser with the " + h(a ? a.name : "liquor") + "?", "toitem") +
      '<div class="tiles">' + byKind("chaser").map(function (c) {
        var left = unitsLeft(c.id);
        return '<button class="tile' + (left != null && left <= 0 ? " is-off" : "") + '" data-act="chaser" data-id="' + h(c.id) + '"><span class="tile-name">' + h(c.name) + "</span>" +
          '<span class="tile-row"><span class="tile-price">' + money(state.prices.mixed) + '</span><span class="tile-left">' + (left == null ? "" : left + " left") + "</span></span></button>";
      }).join("") + "</div>";
  }

  function viewReview() {
    var d = ui.draft, locked = C.orderLocked(state, d);
    var lines = d.lines.map(function (l, i) {
      var p = C.lineLocked(state, l);
      return '<div class="line"><div class="line-top"><span class="line-name">' + h(lineText(l).replace(/^\d+ × /, "")) + '</span><span class="line-price">' + money(p) + "</span></div>" +
        '<div class="line-ctl">' +
        (l.type === "shot" ? '<div class="seg" role="group" aria-label="Single or double">' +
          '<button data-act="dbl" data-i="' + i + '" data-v="0" aria-pressed="' + !l.dbl + '">Single</button>' +
          '<button data-act="dbl" data-i="' + i + '" data-v="1" aria-pressed="' + !!l.dbl + '">Double</button></div>' : "") +
        '<div class="stepper" role="group" aria-label="How many"><button data-act="qty" data-i="' + i + '" data-d="-1" aria-label="One less">−</button>' +
        '<output>' + l.qty + '</output><button data-act="qty" data-i="' + i + '" data-d="1" aria-label="One more">+</button></div>' +
        (l.type === "extra" || l.type === "chaser" ? '<div class="chips">' + [1, 2, 4].map(function (n) {
          return '<button class="chip" data-act="setqty" data-i="' + i + '" data-n="' + n + '" aria-pressed="' + (l.qty === n) + '">' + n + "</button>";
        }).join("") + "</div>" : "") +
        '<button class="btn btn-quiet line-x" data-act="rmline" data-i="' + i + '">Remove</button></div></div>';
    }).join("");

    var pay = '<div class="seg seg-pay" role="group" aria-label="How is it paid">' + [["paid", "Paid"], ["package", "Package"], ["free", "Promo"]].map(function (p) {
      return '<button data-act="pay" data-v="' + p[0] + '" aria-pressed="' + (d.pay === p[0]) + '">' + p[1] + "</button>";
    }).join("") + "</div>";

    var extra = "";
    if (d.pay === "paid") {
      extra = '<label class="field" for="in-changed"><span>Changed price <em>only if you gave a different price for this order</em></span>' +
        '<span class="field-row"><span class="dollar">$</span><input id="in-changed" data-in="changed" inputmode="decimal" autocomplete="off" placeholder="' + (locked == null ? "" : locked) + '" value="' + h(d.changed) + '"></span></label>';
    } else if (d.pay === "free") {
      extra = '<label class="field" for="in-free"><span>Who is the promo for?</span>' +
        '<span class="field-row"><input id="in-free" data-in="freeFor" autocomplete="off" placeholder="Their name" value="' + h(d.freeFor) + '">' + mic("in-free") + "</span></label>" +
        '<p class="hint">Promo is the only reason anything leaves the bar with no money. It goes on the promo list with this name.</p>';
    } else {
      var used = packageNames();
      extra = '<label class="field" for="in-pkg"><span>Name on the package or section</span>' +
        '<span class="field-row"><input id="in-pkg" data-in="pkgName" autocomplete="off" placeholder="Who booked it" value="' + h(d.pkgName) + '">' + mic("in-pkg") + "</span></label>" +
        (used.length ? '<div class="chips" role="group" aria-label="Packages already entered tonight">' + used.map(function (n) {
          return '<button type="button" class="chip chip-big" data-act="pkgpick" data-name="' + h(n) + '" aria-pressed="' + (sameName(d.pkgName, n)) + '">' + h(n) + "</button>";
        }).join("") + "</div>" : "") +
        '<p class="hint">Package means it was already paid for in a table or section package. It leaves the stock, no money is expected at the bar, and it is matched to this name.</p>';
    }

    var slip = d.late ? '<label class="field" for="in-slip"><span>Paper slip number</span><span class="field-row"><input id="in-slip" data-in="slip" inputmode="numeric" autocomplete="off" placeholder="The number printed on the slip" value="' + h(d.slip) + '"></span></label>' : "";

    var total = d.pay === "paid" ? (d.changed !== "" && !isNaN(parseFloat(d.changed)) ? money(parseFloat(d.changed)) : money(locked)) : (d.pay === "free" ? "Promo" : "Package");

    return flowBar(d.late ? "Late order" : "Check the order", "tokind") +
      '<div class="review"><div class="review-lines">' + (lines || '<p class="empty">Nothing in this order yet.</p>') +
      '<button class="btn btn-wide" data-act="tokind">Add more to this order</button></div>' +
      '<div class="review-side">' + slip + pay + extra +
      (ui.err ? '<p class="err" role="alert">' + h(ui.err) + "</p>" : "") +
      '<button class="big big-save" data-act="save"' + (d.lines.length ? "" : " disabled") + "><span>Save order</span><small>" + h(total) + "</small></button></div></div>";
  }

  function viewSaved() {
    var o = state.orders.filter(function (x) { return x.no === ui.last; })[0];
    if (!o) return viewHome();
    return '<section class="saved"><div class="stub" role="status"><small>Saved. Order</small><strong>' + o.no + "</strong>" +
      "<ul>" + o.lines.map(function (l) { return "<li>" + h(lineText(l)) + "</li>"; }).join("") + "</ul>" +
      '<p class="stub-foot">' + (o.pay === "free" ? "Promo, for " + h(o.freeFor) : o.pay === "package" ? "Package: " + (o.pkgName ? h(o.pkgName) : "name not entered") : "Charge " + money(C.orderCharged(state, o))) + "</p></div>" +
      '<p class="hint center">Now bring it out.</p>' +
      '<button class="big" data-act="new"><span>New order</span></button>' +
      '<button class="btn btn-wide" data-act="go" data-view="home">Back to the start</button></section>';
  }

  function viewHistory() {
    var filters = [["all", "All"], ["changed", "Changed price"], ["free", "Promo"], ["package", "Package"], ["late", "Late"], ["void", "Crossed out"]];
    var list = state.orders.slice().reverse().filter(function (o) {
      var f = ui.filter;
      if (f === "void") return !!o.void;
      if (f === "changed") return !o.void && o.pay === "paid" && o.changed != null;
      if (f === "free") return !o.void && o.pay === "free";
      if (f === "package") return !o.void && o.pay === "package";
      if (f === "late") return !o.void && o.late;
      return true;
    });
    return '<section><h1 class="h1">History</h1><p class="hint">Every order, newest first. Tap one to cross it out if it was a mistake. Nothing is ever deleted.</p>' +
      '<div class="chips">' + filters.map(function (f) {
        return '<button class="chip" data-act="filter" data-f="' + f[0] + '" aria-pressed="' + (ui.filter === f[0]) + '">' + f[1] + "</button>";
      }).join("") + "</div>" +
      (list.length ? '<div class="rail">' + list.map(function (o) { return ticket(o, true); }).join("") + "</div>" : '<p class="empty">No orders here.</p>') + "</section>";
  }

  function fig(label, value, cls) {
    return '<div class="fig' + (cls ? " " + cls : "") + '"><dt>' + label + "</dt><dd>" + value + "</dd></div>";
  }

  function viewNumbers() {
    var t = C.totals(state), slips = C.missingSlips(state), lostMoney = 0, lostKnown = false;
    var pour = byKind("liquor").filter(function (a) { return a.shot; }).map(function (a) {
      var p = C.shotPile(state, a.id), m = C.missingMoney(state, a.id);
      if (m != null && m > 0) { lostMoney += m; lostKnown = true; }
      var miss = p.missing == null ? fig("Missing", "Not counted yet", "is-dim")
        : p.missing > 0 ? fig("Missing", h(C.ozText(p.missing)) + (m != null ? " · " + money(m) : " · no shot price"), "is-bad")
          : p.missing < 0 ? fig("Missing", h(C.ozText(p.missing)), "is-warn") : fig("Missing", "Nothing", "is-ok");
      var sold = [];
      if (p.shots) sold.push(plural(p.shots, "shot", "shots"));
      if (p.mixed) sold.push(plural(p.mixed, "mixed drink", "mixed drinks"));
      sold.push(p.recorded ? C.ozNum(p.recorded) + " oz" : "Nothing yet");
      return '<div class="nrow"><h3>' + h(a.name) + "</h3><dl>" +
        fig("Started", plural(p.startBottles, "bottle", "bottles") + " · " + C.ozNum(p.startOz) + " oz") +
        fig("Sold", h(sold.join(" · "))) +
        fig("Should be left", h(C.ozText(p.should))) +
        fig("Counted", p.counted == null ? "Not counted yet" : h(C.ozText(p.counted)), p.counted == null ? "is-dim" : "") + miss + "</dl></div>";
    }).join("");

    var btl = byKind("liquor").filter(function (a) { return a.btl; }).map(function (a) {
      var p = C.bottlePile(state, a.id);
      var miss = p.missing == null ? fig("Missing", "Not counted yet", "is-dim")
        : p.missing > 0 ? fig("Missing", plural(p.missing, "bottle", "bottles") + (a.bottlePrice != null ? " · " + money(p.missing * a.bottlePrice) : ""), "is-bad")
          : p.missing < 0 ? fig("Missing", "over by " + plural(-p.missing, "bottle", "bottles"), "is-warn") : fig("Missing", "Nothing", "is-ok");
      return '<div class="nrow"><h3>' + h(a.name) + "</h3><dl>" + fig("Started", plural(p.start, "bottle", "bottles")) + fig("Out", plural(p.out, "bottle", "bottles")) +
        fig("Should be left", plural(p.should, "bottle", "bottles")) + fig("Counted", p.counted == null ? "Not counted yet" : plural(p.counted, "bottle", "bottles"), p.counted == null ? "is-dim" : "") + miss + "</dl></div>";
    }).join("");

    var units = byKind("extra").concat(byKind("chaser")).map(function (a) {
      var p = C.unitPile(state, a.id);
      return '<div class="nrow"><h3>' + h(a.name) + "</h3><dl>" +
        fig("Started", p.tracked ? p.start : "Not counted in", p.tracked ? "" : "is-dim") + fig("Sold on its own", p.out) +
        (a.kind === "chaser" ? fig("Mixed drinks made with it", p.mixedWith) : "") +
        fig("Should be left", p.tracked ? p.should : "unknown", p.tracked ? "" : "is-dim") +
        fig("Counted", p.counted == null ? "Not counted yet" : p.counted, p.counted == null ? "is-dim" : "") + "</dl></div>";
    }).join("");

    var free = state.orders.filter(function (o) { return !o.void && o.pay === "free"; }).map(function (o) {
      return "<li><b>" + h(o.freeFor) + "</b> " + o.lines.map(function (l) { return h(lineText(l)); }).join(", ") + " · worth " + money(C.orderLocked(state, o)) + " · entered by " + h(o.who) + "</li>";
    }).join("");

    /* Packages, grouped by the name on them: this name got these bottles. */
    var packs = {}, packOrder = [];
    state.orders.forEach(function (o) {
      if (o.void || o.pay !== "package") return;
      var name = String(o.pkgName || "").trim() || "Name not entered", key = name.toLowerCase();
      if (!packs[key]) { packs[key] = { name: name, lines: [], worth: 0, nos: [] }; packOrder.push(key); }
      o.lines.forEach(function (l) { packs[key].lines.push(lineText(l)); });
      packs[key].worth += C.orderLocked(state, o) || 0;
      packs[key].nos.push(o.no);
    });
    var packList = packOrder.map(function (k) {
      var p = packs[k];
      return "<li><b>" + h(p.name) + "</b> " + h(p.lines.join(", ")) + " · worth " + money(p.worth) + " · " + (p.nos.length === 1 ? "order " : "orders ") + p.nos.join(", ") + "</li>";
    }).join("");

    return '<section><h1 class="h1">Numbers</h1>' +
      '<dl class="sum">' +
      fig("Orders recorded", t.orders + (t.crossed ? " <small>(" + t.crossed + " crossed out)</small>" : "")) +
      fig("Bar should have taken", money(t.taken)) +
      fig("Changed prices", t.changedCount + (t.changedCount ? " <small>" + money(t.changedUnder) + " under the locked price</small>" : "")) +
      fig("Promo", t.freeCount + (t.freeCount ? " <small>worth " + money(t.freeValue) + "</small>" : "")) +
      fig("Package orders", t.packageCount + (t.packageCount ? " <small>worth " + money(t.packageValue) + "</small>" : "")) +
      fig("Missing so far", lostKnown ? money(lostMoney) : "Count first", lostKnown ? "is-bad" : "is-dim") +
      "</dl>" +
      '<p class="hint">"Should be left" is the start count less what was recorded. "Missing" shows once the end count is entered in Stock. One bottle is 24 ounces of pours: 16 mixed drinks at 1.5 ounces, or 12 shots at 2 ounces.</p>' +
      '<h2 class="h">Shots and mixed drinks pile</h2>' + (pour || '<p class="empty">No bottles were put in this pile.</p>') +
      '<h2 class="h">Bottle sales pile</h2>' + (btl || '<p class="empty">No bottles were put in this pile.</p>') +
      '<h2 class="h">Extras and chasers</h2>' + units +
      '<h2 class="h">Paper slips</h2>' + (slips.length ? '<p class="alert">Slips never entered: <b>' + slips.join(", ") + "</b>. Find them and enter them as late orders.</p>" : '<p class="empty">No slips are missing.</p>') +
      '<h2 class="h">Packages by name</h2>' + (packList ? '<ul class="plain">' + packList + "</ul>" : '<p class="empty">No package orders yet.</p>') +
      '<h2 class="h">Promo list</h2>' + (free ? '<ul class="plain">' + free + "</ul>" : '<p class="empty">Nothing went out as promo.</p>') +
      '<h2 class="h">End of the night</h2><button class="btn btn-wide" data-act="tab" data-tab="saved">Archive this night</button>' +
      "</section>";
  }

  function stepper(kind, id, value, label) {
    return '<div class="stepper" role="group" aria-label="' + h(label) + '"><button data-act="step" data-k="' + kind + '" data-id="' + h(id) + '" data-d="-1" aria-label="One less">−</button>' +
      "<output>" + value + '</output><button data-act="step" data-k="' + kind + '" data-id="' + h(id) + '" data-d="1" aria-label="One more">+</button></div>';
  }

  function sameName(a, b) { return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase(); }

  /* Package names already entered tonight, newest first, so the same name is tapped and not retyped. */
  function packageNames() {
    var seen = {}, out = [];
    for (var i = state.orders.length - 1; i >= 0 && out.length < 8; i--) {
      var o = state.orders[i], n = String(o.pkgName || "").trim();
      if (o.void || o.pay !== "package" || !n || seen[n.toLowerCase()]) continue;
      seen[n.toLowerCase()] = true; out.push(n);
    }
    return out;
  }

  function mic(forId) {
    return '<button type="button" class="mic" data-act="mic" data-for="' + forId + '" aria-label="Say it instead of typing"' + (micFor === forId ? ' aria-pressed="true"' : "") + ">" + (micFor === forId ? "Listening" : "Speak") + "</button>";
  }

  function viewStock() {
    var tabs = [["start", "Start count"], ["end", "End count"], ["prices", "Prices"], ["saved", "Saved nights"], ["people", "People and tools"]];
    var out = '<section><h1 class="h1">Stock</h1><div class="chips">' + tabs.map(function (t) {
      return '<button class="chip" data-act="tab" data-tab="' + t[0] + '" aria-pressed="' + (ui.tab === t[0]) + '">' + t[1] + "</button>";
    }).join("") + "</div>";

    if (ui.tab === "start") {
      out += '<p class="hint">Before the doors open, count every bottle and split each brand into two piles: bottles to pour from, and bottles to sell whole. ' +
        (state.orders.length ? "Orders have started, so every change here is written in the change log." : "") + "</p>" +
        byKind("liquor").map(function (a) {
          return '<div class="srow"><h3>' + h(a.name) + (a.note ? " <small>" + h(a.note) + "</small>" : "") + '</h3><div class="srow-ctl">' +
            '<label><span>For shots and mixed drinks</span>' + stepper("shot", a.id, a.shot || 0, "Bottles for shots") + "</label>" +
            '<label><span>For bottle sales</span>' + stepper("btl", a.id, a.btl || 0, "Bottles for bottle sales") + "</label>" +
            (a.btl ? '<button class="btn btn-quiet" data-act="move" data-id="' + h(a.id) + '">Move 1 to the shots pile</button>' : "") + "</div></div>";
        }).join("") +
        '<h2 class="h">Extras and chasers</h2>' + byKind("extra").concat(byKind("chaser")).map(function (a) {
          return '<div class="srow"><h3>' + h(a.name) + '</h3><div class="srow-ctl"><label><span>How many</span>' + stepper("units", a.id, a.units == null ? "?" : a.units, "How many") + "</label></div></div>";
        }).join("") +
        '<h2 class="h">Add something that is not listed</h2><div class="addrow"><label class="field" for="in-item"><span>Name</span><span class="field-row"><input id="in-item" autocomplete="off" placeholder="For example Patrón Silver">' + mic("in-item") + "</span></label>" +
        '<label class="field" for="in-kind"><span>What is it?</span><select id="in-kind"><option value="liquor">Liquor</option><option value="chaser">Chaser</option><option value="extra">Extra</option></select></label>' +
        '<button class="btn" data-act="additem">Add it</button></div>' + (ui.err ? '<p class="err" role="alert">' + h(ui.err) + "</p>" : "");
    }

    if (ui.tab === "end") {
      out += '<p class="hint">At the end of the night, count what is really there. A question mark means not counted yet. An open bottle is counted in quarters: one quarter is 6 ounces. Tap minus once to say there are none left.</p>' +
        byKind("liquor").map(function (a) {
          var c = state.count[a.id] || {}, rows = "";
          if (a.shot) rows += '<label><span>Shots pile: full bottles</span>' + stepper("full", a.id, c.full == null ? "?" : c.full, "Full bottles left") + "</label>" +
            '<label><span>Shots pile: open bottles, in quarters</span>' + stepper("q", a.id, c.q == null ? "?" : quarters(c.q), "Open bottles in quarters") + "</label>";
          if (a.btl) rows += '<label><span>Bottle sales pile: unopened</span>' + stepper("cbtl", a.id, c.btl == null ? "?" : c.btl, "Unopened bottles left") + "</label>";
          return rows ? '<div class="srow"><h3>' + h(a.name) + '</h3><div class="srow-ctl">' + rows + "</div></div>" : "";
        }).join("") +
        '<h2 class="h">Extras and chasers</h2>' + byKind("extra").concat(byKind("chaser")).map(function (a) {
          var c = state.count[a.id] || {};
          return '<div class="srow"><h3>' + h(a.name) + '</h3><div class="srow-ctl"><label><span>Left</span>' + stepper("cunits", a.id, c.units == null ? "?" : c.units, "How many left") + "</label></div></div>";
        }).join("") +
        '<h2 class="h">Paper slips</h2><label class="field" for="in-slips"><span>Highest slip number used tonight <em>so a slip that was never entered shows up</em></span>' +
        '<span class="field-row"><input id="in-slips" data-in="slipsUsed" inputmode="numeric" autocomplete="off" value="' + (state.slipsUsed || "") + '" placeholder="0"></span></label>';
    }

    if (ui.tab === "prices") {
      if (!ui.unlock) {
        out += '<p class="hint">Prices are locked. A bartender cannot change them; a different price for one order goes in the changed price field on that order. House shots are $10 and named liquor shots are $15. Every shot is 2 ounces and a mixed drink is 1.5 ounces.</p>' +
          '<dl class="plist">' + fig("Mixed drink", money(state.prices.mixed)) + fig("Chaser on its own", money(state.prices.chaser)) +
          byKind("extra").map(function (a) { return fig(h(a.name), money(a.price)); }).join("") + "</dl>" +
          '<dl class="plist">' + byKind("liquor").map(function (a) {
            return fig(h(a.name), "Shot " + (a.shotPrice == null ? '<span class="is-warn-t">not set</span>' : money(a.shotPrice)) + " (" + C.ozNum(C.shotOz(a)) + " oz) · Double " + (a.shotPrice == null ? "not set" : money(a.shotPrice * 2)) + " · Bottle " + (a.bottlePrice == null ? "not sold" : money(a.bottlePrice)));
          }).join("") + "</dl>" +
          '<button class="btn btn-wide" data-act="unlock">Unlock prices to change them</button>';
      } else {
        out += '<p class="hint">Prices are unlocked. Leave a box empty for "not set". Every change is written in the change log.</p>' +
          '<div class="field"><span>Size of every shot, all liquors at once</span><span class="chips">' + [2, 1.5].map(function (oz) {
            var all = byKind("liquor").every(function (a) { return C.shotOz(a) === oz; });
            return '<button type="button" class="chip chip-big" data-act="allshotoz" data-oz="' + oz + '" aria-pressed="' + all + '">' + oz + " oz</button>";
          }).join("") + "</span></div>" +
          '<div class="pedit">' + priceIn("g", "mixed", "Mixed drink", state.prices.mixed) + priceIn("g", "chaser", "Chaser on its own", state.prices.chaser) +
          byKind("extra").map(function (a) { return priceIn(a.id, "price", a.name, a.price); }).join("") +
          byKind("liquor").map(function (a) { return priceIn(a.id, "shotPrice", a.name + ": one shot", a.shotPrice) + (a.shot || a.shotPrice != null ? sizeIn(a) : "") + priceIn(a.id, "bottlePrice", a.name + ": one bottle", a.bottlePrice); }).join("") + "</div>" +
          '<button class="big big-save" data-act="lock"><span>Lock prices</span></button>';
      }
    }

    if (ui.tab === "saved") out += savedNightsHtml();

    if (ui.tab === "people") {
      out += '<h2 class="h">Who is entering orders on this device?</h2><div class="chips">' + state.people.map(function (p) {
        return '<button class="chip chip-big" data-act="who" data-name="' + h(p) + '" aria-pressed="' + (state.who === p) + '">' + h(p) + "</button>";
      }).join("") + "</div>" +
        '<div class="addrow"><label class="field" for="in-person"><span>Add a name</span><span class="field-row"><input id="in-person" autocomplete="off" placeholder="First name">' + mic("in-person") + '</span></label><button class="btn" data-act="addperson">Add</button></div>' +
        (ui.err ? '<p class="err" role="alert">' + h(ui.err) + "</p>" : "") +
        '<h2 class="h">Look</h2><div class="seg"><button data-act="look" data-v="night" aria-pressed="' + (state.look === "night") + '">Night</button><button data-act="look" data-v="day" aria-pressed="' + (state.look === "day") + '">Day</button></div>' +
        '<h2 class="h">Tools</h2><div class="stack">' +
        '<button class="btn btn-wide" data-act="tab" data-tab="saved">Archive this night and start clean</button>' +
        '<button class="btn btn-wide" data-act="confirm" data-what="reset">' + (ui.confirm === "reset" ? "Tap again to reset the stock and prices" : "Reset the stock and prices to the practice set") + "</button></div>" +
        '<p class="hint">Nothing is ever deleted. A reset saves the night to Saved nights first.</p>' +
        '<p class="hint">' + (storageOk ? "Everything is kept on this device only. Another phone or tablet will not see these orders yet." : "This browser is not letting the page save. Orders will be lost if the page is closed.") + "</p>" +
        '<h2 class="h">Change log</h2>' + (state.log.length ? '<ul class="plain">' + state.log.slice(0, 40).map(function (l) {
          return "<li><b>" + h(clock(l.t)) + " · " + h(l.who) + "</b> " + h(l.text) + "</li>";
        }).join("") + "</ul>" : '<p class="empty">No changes yet.</p>');
    }
    return out + "</section>";
  }

  function sizeIn(a) {
    return '<div class="field"><span>' + h(a.name) + ': shot size</span><span class="chips">' + [2, 1.5].map(function (oz) {
      return '<button type="button" class="chip chip-big" data-act="shotoz" data-id="' + h(a.id) + '" data-oz="' + oz + '" aria-pressed="' + (C.shotOz(a) === oz) + '">' + oz + " oz</button>";
    }).join("") + "</span></div>";
  }

  function priceIn(id, k, label, v) {
    var fid = "p-" + id + "-" + k;
    return '<label class="field" for="' + h(fid) + '"><span>' + h(label) + '</span><span class="field-row"><span class="dollar">$</span><input id="' + h(fid) + '" data-in="price" data-id="' + h(id) + '" data-k="' + k + '" inputmode="decimal" autocomplete="off" value="' + (v == null ? "" : v) + '" placeholder="not set"></span></label>';
  }

  function render() {
    document.documentElement.setAttribute("data-look", state.look === "day" ? "day" : "night");
    var inFlow = { kind: 1, item: 1, chaser: 1, review: 1 }[ui.view];
    var views = { home: viewHome, kind: viewKind, item: viewItem, chaser: viewChaser, review: viewReview, saved: viewSaved, history: viewHistory, numbers: viewNumbers, stock: viewStock };
    if (inFlow && !ui.draft) ui.view = "home";
    app.innerHTML = header() + '<main class="main' + (inFlow ? " in-flow" : "") + '" id="main">' + (views[ui.view] || viewHome)() + "</main>" + (inFlow ? "" : nav());
    app.classList.toggle("has-mic", !!dict);
  }

  function go(view) { ui.view = view; ui.err = ""; ui.confirm = ""; ui.open = null; ui.voiding = null; render(); var m = document.getElementById("main"); if (m) m.scrollTop = 0; }

  /* ---------- actions ---------- */

  function newDraft(late) { ui.draft = { lines: [], pay: "paid", changed: "", freeFor: "", pkgName: "", late: !!late, slip: "" }; ui.kind = null; ui.pick = null; go("kind"); }

  var actions = {
    go: function (d) { go(d.view); },
    "new": function () { newDraft(false); },
    newlate: function () { newDraft(true); },
    cancel: function () { ui.draft = null; go("home"); },
    tokind: function () { go("kind"); },
    toitem: function () { go("item"); },
    review: function () { go("review"); },
    kind: function (d) { ui.kind = d.kind; go("item"); },
    item: function (d, el) {
      if (el.classList.contains("is-off")) return;
      if (d.type === "mixed") { ui.pick = d.id; go("chaser"); return; }
      var l = { type: d.type, item: d.id, qty: 1 };
      if (d.type === "shot") l.dbl = false;
      ui.draft.lines.push(l); go("review");
    },
    chaser: function (d, el) {
      if (el.classList.contains("is-off")) return;
      ui.draft.lines.push({ type: "mixed", item: ui.pick, chaser: d.id, qty: 1 }); go("review");
    },
    qty: function (d) { changeQty(+d.i, ui.draft.lines[+d.i].qty + (+d.d)); },
    setqty: function (d) { changeQty(+d.i, +d.n); },
    dbl: function (d) {
      var l = ui.draft.lines[+d.i], want = d.v === "1";
      if (want && !l.dbl && ozLeft(l.item) < l.qty * C.shotOz(it(l.item))) { ui.err = "Not enough " + it(l.item).name + " left by the count for a double."; render(); return; }
      l.dbl = want; ui.err = ""; render();
    },
    rmline: function (d) { ui.draft.lines.splice(+d.i, 1); ui.err = ""; render(); },
    update: function () { if (ui.update) goVersion(ui.update); },
    pay: function (d) { ui.draft.pay = d.v; ui.err = ""; render(); },
    pkgpick: function (d) { ui.draft.pkgName = d.name; ui.err = ""; render(); },
    save: saveOrder,
    open: function (d) { var n = +d.no; ui.open = ui.open === n ? null : n; ui.voiding = null; render(); },
    voiding: function (d) { ui.voiding = +d.no; render(); },
    "void": function (d) {
      var o = orderNo(+d.no); if (!o) return;
      o.void = { reason: d.reason, who: state.who, t: Date.now() };
      log("crossed out order " + o.no + " (" + d.reason + ")"); save(); ui.voiding = null; render();
    },
    unvoid: function (d) { var o = orderNo(+d.no); if (!o) return; o.void = null; log("put order " + o.no + " back"); save(); render(); },
    filter: function (d) { ui.filter = d.f; ui.open = null; render(); },
    tab: function (d) { ui.view = "stock"; ui.tab = d.tab; ui.err = ""; ui.confirm = ""; ui.unlock = false; ui.showText = null; render(); var m = document.getElementById("main"); if (m) m.scrollTop = 0; },
    step: function (d) { step(d.k, d.id, +d.d); },
    move: function (d) {
      var a = it(d.id); if (!a || !a.btl) return;
      a.btl--; a.shot = (a.shot || 0) + 1;
      log("moved 1 " + a.name + " from bottle sales to the shots pile"); save(); render();
    },
    additem: function () {
      var name = (document.getElementById("in-item").value || "").trim(), kind = document.getElementById("in-kind").value;
      if (!name) { ui.err = "Type or say the name first."; render(); return; }
      var id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36);
      var a = kind === "liquor" ? liquor(id, name, 0, 0, null, null) : kind === "chaser" ? { id: id, name: name, kind: "chaser", units: null } : { id: id, name: name, kind: "extra", units: null, price: null };
      state.items.push(a); log("added " + name + " to the stock list"); ui.err = ""; save(); render();
    },
    unlock: function () { ui.unlock = true; log("unlocked the prices"); save(); render(); },
    lock: function () { ui.unlock = false; log("locked the prices"); save(); render(); },
    allshotoz: function (d) {
      var oz = +d.oz;
      if (!ui.unlock || (oz !== 1.5 && oz !== 2)) return;
      var changed = false;
      byKind("liquor").forEach(function (a) { if (C.shotOz(a) !== oz) { a.shotOz = oz; changed = true; } });
      if (changed) { log("set every shot to " + oz + " oz"); save(); }
      render();
    },
    shotoz: function (d) {
      var a = it(d.id), oz = +d.oz;
      if (!a || !ui.unlock || (oz !== 1.5 && oz !== 2)) return;
      if (C.shotOz(a) !== oz) { a.shotOz = oz; log("set the " + a.name + " shot size to " + oz + " oz"); save(); }
      render();
    },
    who: function (d) { state.who = d.name; save(); render(); },
    addperson: function () {
      var name = (document.getElementById("in-person").value || "").trim();
      if (!name) { ui.err = "Type or say a name first."; render(); return; }
      if (state.people.indexOf(name) < 0) state.people.push(name);
      state.who = name; ui.err = ""; save(); render();
    },
    look: function (d) { state.look = d.v; save(); render(); },
    /* The pretend starter orders are made up, so they are simply cleared. Anything a person entered is archived first. */
    clean: function () {
      if (hasRealOrders()) { ui.view = "stock"; ui.tab = "saved"; ui.err = ""; ui.confirm = ""; render(); return; }
      clearOrders(); go("home");
    },
    archive: function () {
      if (ui.confirm !== "archive") {
        if (!state.orders.length && !hasCounts()) { ui.err = "Nothing to archive yet. There are no orders and no end count."; render(); return; }
        ui.err = ""; ui.confirm = "archive"; render(); return;
      }
      ui.confirm = "";
      var box = document.getElementById("in-night");
      if (archiveNight(box ? box.value : ui.nightName)) { ui.err = ""; ui.nightName = null; }
      render();
    },
    "export": function (d) { var a = nightById(d.id); if (a) exportNight(a); },
    sendtext: function (d) {
      var a = nightById(d.id); if (!a) return;
      if (navigator.share) { try { navigator.share({ title: a.name, text: nightText(a) }).catch(function () {}); return; } catch (e) {} }
      ui.showText = String(ui.showText) === String(a.id) ? null : a.id; render();
    },
    confirm: function (d) {
      if (ui.confirm !== d.what) { ui.confirm = d.what; render(); return; }
      if (d.what === "clear") clearOrders();
      else if (hasRealOrders() && !archiveNight(state.party)) { ui.confirm = ""; ui.view = "stock"; ui.tab = "saved"; render(); return; }
      else { var keep = { who: state.who, people: state.people, look: state.look }; state = defaults(false); state.who = keep.who; state.people = keep.people; state.look = keep.look; save(); }
      ui.confirm = ""; render();
    },
    /* No redraw here: a redraw would wipe words already typed in the box. */
    mic: function (d, el) {
      if (!dict) return;
      if (micFor) {
        var was = micFor; micFor = null; resetMics();
        dict.stop().catch(function () {});
        if (was === d["for"]) return;
      }
      micFor = d["for"];
      el.setAttribute("aria-pressed", "true"); el.textContent = "Listening";
      dict.start().catch(function () { micFor = null; resetMics(); });
    }
  };

  function resetMics() {
    document.querySelectorAll(".mic").forEach(function (b) { b.setAttribute("aria-pressed", "false"); b.textContent = "Speak"; });
  }

  function orderNo(n) { return state.orders.filter(function (o) { return o.no === n; })[0]; }

  function clearOrders() { state.orders = []; state.count = {}; state.slipsUsed = 0; state.nextNo = 1; state.log = []; state.pretend = false; save(); }

  function changeQty(i, n) {
    var l = ui.draft.lines[i]; if (!l) return;
    if (n < 1) n = 1;
    var add = n - l.qty;
    if (add > 0) {
      var a = it(l.item);
      if ((l.type === "shot" || l.type === "mixed") && ozLeft(l.item) < add * (l.type === "mixed" ? C.MIXED_OZ : C.shotOz(a) * (l.dbl ? 2 : 1))) { ui.err = "Only " + C.ozText(Math.max(ozLeft(l.item), 0)) + " more of " + a.name + " left by the count."; render(); return; }
      if (l.type === "bottle" && bottlesLeft(l.item) < add) { ui.err = "No more " + a.name + " bottles left by the count."; render(); return; }
      var ul = unitsLeft(l.item);
      if ((l.type === "extra" || l.type === "chaser") && ul != null && ul < add) { ui.err = "Only " + Math.max(ul, 0) + " more " + a.name + " left by the count."; render(); return; }
    }
    l.qty = n; ui.err = ""; render();
  }

  function step(k, id, d) {
    var a = it(id); if (!a) return;
    if (k === "shot" || k === "btl" || k === "units") {
      var cur = a[k] == null ? 0 : a[k], next = Math.max(0, cur + d);
      if (k === "units" && a.units == null && d < 0) next = 0;
      if (next === a[k]) return;
      a[k] = next;
      if (state.orders.length) log("set " + a.name + (k === "shot" ? " shots pile" : k === "btl" ? " bottle sales pile" : "") + " to " + next);
    } else {
      var c = state.count[id] || (state.count[id] = {});
      var f = { full: "full", q: "q", cbtl: "btl", cunits: "units" }[k];
      c[f] = c[f] == null ? (d > 0 ? 1 : 0) : Math.max(0, c[f] + d);
    }
    save(); render();
  }

  function saveOrder() {
    var d = ui.draft; if (!d || !d.lines.length) return;
    var changed = null, slip = null;
    if (d.late) {
      slip = parseInt(d.slip, 10);
      if (!slip || slip < 1) { ui.err = "Type the number printed on the paper slip."; render(); return; }
      if (state.orders.some(function (o) { return !o.void && o.late && o.slip === slip; })) { ui.err = "Slip " + slip + " was already entered."; render(); return; }
    }
    if (d.pay === "paid" && String(d.changed).trim() !== "") {
      changed = parseFloat(String(d.changed).replace(/[$,\s]/g, ""));
      if (isNaN(changed) || changed < 0) { ui.err = "The changed price has to be a number, like 8 or 12.50."; render(); return; }
    }
    if (d.pay === "paid" && changed == null && C.orderLocked(state, d) == null) { ui.err = "Something in this order has no price yet. Set it in Stock, or type a changed price."; render(); return; }
    if (d.pay === "free" && !String(d.freeFor).trim()) { ui.err = "Say who the promo is for, so it shows on the promo list."; render(); return; }
    if (d.pay === "package" && !String(d.pkgName || "").trim()) { ui.err = "Put the name on the package or section, so it can be matched up."; render(); return; }
    var pkgName = "";
    if (d.pay === "package") {
      pkgName = String(d.pkgName).trim();
      var known = packageNames().filter(function (n) { return sameName(n, pkgName); })[0];
      if (known) pkgName = known;
    }
    var o = {
      no: state.nextNo++, t: Date.now(), who: state.who, lines: d.lines, pay: d.pay, changed: changed,
      freeFor: d.pay === "free" ? String(d.freeFor).trim() : "", pkgName: pkgName, late: d.late, slip: slip, void: null
    };
    state.orders.push(o); save();
    ui.draft = null; ui.last = o.no; go("saved");
  }

  var inputs = {
    changed: function (v) { ui.draft.changed = v; },
    freeFor: function (v) { ui.draft.freeFor = v; },
    nightName: function (v) { ui.nightName = v; },
    pkgName: function (v) { ui.draft.pkgName = v; },
    slip: function (v) { ui.draft.slip = v; },
    slipsUsed: function (v) { state.slipsUsed = Math.max(0, parseInt(v, 10) || 0); save(); },
    price: function (v, d) {
      var n = String(v).trim() === "" ? null : parseFloat(v);
      if (n != null && (isNaN(n) || n < 0)) return;
      if (d.id === "g") state.prices[d.k] = n; else { var a = it(d.id); if (a) a[d.k] = n; }
      save();
    }
  };

  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!el || el.disabled) return;
    var a = actions[el.dataset.act];
    if (a) a(el.dataset, el);
  });
  document.addEventListener("input", function (e) {
    var el = e.target, k = el && el.dataset ? el.dataset["in"] : null;
    if (k && inputs[k]) inputs[k](el.value, el.dataset);
  });
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el && el.dataset && el.dataset["in"] === "price") {
      var a = el.dataset.id === "g" ? null : it(el.dataset.id);
      var what = a ? a.name + (el.dataset.k === "shotPrice" ? " shot" : el.dataset.k === "bottlePrice" ? " bottle" : "") : (el.dataset.k === "mixed" ? "mixed drink" : "chaser");
      log("set the " + what + " price to " + (el.value.trim() === "" ? "not set" : money(parseFloat(el.value)))); save();
    }
  });

  /* ---------- speech to text, where the viewer's app offers it ---------- */

  function micHeard(text) {
    var el = micFor && document.getElementById(micFor);
    if (!el || !text) return;
    el.value = (el.value ? el.value + " " : "") + String(text).trim();
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /* On a plain web page (not inside the Claude app) use the browser's own listening, when it has one. */
  function browserMic() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null;
    function done() { rec = null; if (micFor) { micFor = null; resetMics(); } }
    return {
      start: function () {
        try {
          rec = new SR();
          rec.lang = "en-US"; rec.interimResults = false; rec.maxAlternatives = 1;
          rec.onresult = function (e) {
            var r = e.results && e.results[e.results.length - 1];
            if (r && r[0]) micHeard(r[0].transcript);
          };
          rec.onerror = done; rec.onend = done;
          rec.start();
          return Promise.resolve();
        } catch (e) { rec = null; return Promise.reject(e); }
      },
      stop: function () { try { if (rec) rec.stop(); } catch (e) {} return Promise.resolve(); }
    };
  }

  function wireMic() {
    if (!window.claude || !window.claude.use) {
      dict = browserMic();
      if (dict) app.classList.add("has-mic");
      return;
    }
    window.claude.use("dictation").then(function (d) {
      if (!d) return;
      dict = d;
      d.onFinal(function (r) {
        var el = micFor && document.getElementById(micFor);
        if (!el || !r || !r.text) return;
        el.value = (el.value ? el.value + " " : "") + r.text.trim();
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      d.onState(function (r) { if (r && r.state === "idle" && micFor) { micFor = null; resetMics(); } });
      app.classList.add("has-mic");
    }).catch(function () {});
  }

  /* ---------- saved nights (archive) ----------
     Archive saves the whole night as one entry on this device, then clears the orders and counts.
     The stock and the prices are left exactly as they are. Nothing is ever deleted: there is no delete button.
     A saved night can be exported as a file (opens in Excel, Numbers or Sheets) or sent as text. */

  var AKEY = "party-setup-bar-archive-v1";

  function loadArchives() {
    try { var a = JSON.parse(localStorage.getItem(AKEY) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function nightById(id) { return loadArchives().filter(function (a) { return String(a.id) === String(id); })[0] || null; }
  function hasRealOrders() { return state.orders.some(function (o) { return !o.pretend; }); }
  function hasCounts() { for (var k in state.count) return true; return false; }

  function dateTime(t) {
    try { return new Date(t).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }
    catch (e) { return String(new Date(t)); }
  }

  function nightSum(a) {
    var t = C.totals(a), lost = 0, known = false;
    a.items.forEach(function (i) {
      if (i.kind !== "liquor" || !i.shot) return;
      var m = C.missingMoney(a, i.id);
      if (m != null) { known = true; if (m > 0) lost += m; }
    });
    return { t: t, lost: known ? lost : null };
  }

  /* Returns true when the night is safely saved and the orders are cleared. If saving fails, nothing is cleared. */
  function archiveNight(name) {
    if (!state.orders.length && !hasCounts()) { ui.err = "Nothing to archive yet. There are no orders and no end count."; return false; }
    var list = loadArchives();
    var entry = {
      id: Date.now(), name: String(name || "").trim() || state.party, t: Date.now(), by: state.who,
      orders: state.orders, count: state.count,
      items: JSON.parse(JSON.stringify(state.items)), prices: JSON.parse(JSON.stringify(state.prices)),
      slipsUsed: state.slipsUsed, log: state.log
    };
    list.unshift(entry);
    var ok = true;
    try { localStorage.setItem(AKEY, JSON.stringify(list)); } catch (e) { ok = false; }
    if (ok) { var back = loadArchives(); ok = back.length === list.length && back[0].id === entry.id && back[0].orders.length === entry.orders.length; }
    if (!ok) { ui.err = "This device could not save the night, so nothing was cleared. The orders are still here."; return false; }
    var n = state.orders.length;
    state.orders = []; state.count = {}; state.slipsUsed = 0; state.nextNo = 1; state.pretend = false; state.log = [];
    log("archived the night as \"" + entry.name + "\": " + plural(n, "order", "orders") + " saved, orders and counts cleared, stock and prices kept");
    save();
    return true;
  }

  function payWord(o) { return o.pay === "free" ? "Promo" : o.pay === "package" ? "Package" : "Paid"; }
  function payName(o) { return o.pay === "free" ? (o.freeFor || "") : o.pay === "package" ? (o.pkgName || "") : ""; }

  function packsOf(src) {
    var packs = {}, order = [];
    src.orders.forEach(function (o) {
      if (o.void || o.pay !== "package") return;
      var name = String(o.pkgName || "").trim() || "Name not entered", key = name.toLowerCase();
      if (!packs[key]) { packs[key] = { name: name, lines: [], worth: 0 }; order.push(key); }
      o.lines.forEach(function (l) { packs[key].lines.push(lineText(l, src)); });
      packs[key].worth += C.orderLocked(src, o) || 0;
    });
    return order.map(function (k) { return packs[k]; });
  }

  /* The saved night as words, for a message or a note. */
  function nightText(a) {
    var s = nightSum(a), t = s.t, slips = C.missingSlips(a), out = [];
    out.push(a.name, "Archived " + dateTime(a.t) + " by " + a.by, "");
    out.push("Orders: " + t.orders + (t.crossed ? " (" + t.crossed + " crossed out)" : ""));
    out.push("Bar should have taken: " + money(t.taken));
    out.push("Changed prices: " + t.changedCount + (t.changedCount ? ", " + money(t.changedUnder) + " under the locked price" : ""));
    out.push("Promo: " + t.freeCount + (t.freeCount ? ", worth " + money(t.freeValue) : ""));
    out.push("Packages: " + t.packageCount + (t.packageCount ? ", worth " + money(t.packageValue) : ""));
    out.push("Missing: " + (s.lost == null ? "not counted" : money(s.lost)));
    out.push("Paper slips never entered: " + (slips.length ? slips.join(", ") : "none"));
    var packs = packsOf(a);
    if (packs.length) { out.push("", "PACKAGES BY NAME"); packs.forEach(function (p) { out.push(p.name + ": " + p.lines.join(", ") + " · worth " + money(p.worth)); }); }
    var promo = a.orders.filter(function (o) { return !o.void && o.pay === "free"; });
    if (promo.length) { out.push("", "PROMO LIST"); promo.forEach(function (o) { out.push(o.freeFor + ": " + o.lines.map(function (l) { return lineText(l, a); }).join(", ") + " · worth " + money(C.orderLocked(a, o))); }); }
    var pour = a.items.filter(function (i) { return i.kind === "liquor" && i.shot; });
    if (pour.length) {
      out.push("", "SHOTS AND MIXED DRINKS PILE");
      pour.forEach(function (i) {
        var p = C.shotPile(a, i.id), m = C.missingMoney(a, i.id);
        out.push(i.name + ": started " + plural(p.startBottles, "bottle", "bottles") + ", sold " + plural(p.shots, "shot", "shots") + " and " + plural(p.mixed, "mixed drink", "mixed drinks") + " (" + C.ozNum(p.recorded) + " oz), should be left " + C.ozText(p.should) +
          ", counted " + (p.counted == null ? "not counted" : C.ozText(p.counted)) + ", missing " + (p.missing == null ? "not counted" : p.missing > 0 ? C.ozText(p.missing) + (m != null ? " = " + money(m) : "") : p.missing < 0 ? C.ozText(p.missing) : "nothing"));
      });
    }
    var btl = a.items.filter(function (i) { return i.kind === "liquor" && i.btl; });
    if (btl.length) {
      out.push("", "BOTTLE SALES PILE");
      btl.forEach(function (i) {
        var p = C.bottlePile(a, i.id);
        out.push(i.name + ": started " + p.start + ", out " + p.out + ", should be left " + p.should + ", counted " + (p.counted == null ? "not counted" : p.counted) + ", missing " + (p.missing == null ? "not counted" : p.missing));
      });
    }
    out.push("", "ORDERS");
    a.orders.forEach(function (o) {
      var locked = C.orderLocked(a, o), tail;
      if (o.pay === "paid") tail = "Paid " + money(C.orderCharged(a, o)) + (o.changed != null ? " (changed from " + money(locked) + ")" : "");
      else tail = payWord(o) + (payName(o) ? " for " + payName(o) : "") + " (worth " + money(locked) + ")";
      out.push("#" + o.no + " " + clock(o.t) + " " + o.who + " · " + o.lines.map(function (l) { return lineText(l, a); }).join(", ") + " · " + tail +
        (o.late ? " · late, slip " + o.slip : "") + (o.void ? " · CROSSED OUT: " + o.void.reason : ""));
    });
    return out.join("\n");
  }

  /* The saved night as a spreadsheet file. */
  function csvCell(v) {
    v = v == null ? "" : String(v);
    if (/^[=+\-@]/.test(v) && isNaN(Number(v))) v = "'" + v; /* a typed name must never run as a formula */
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function nightCsv(a) {
    var s = nightSum(a), t = s.t, slips = C.missingSlips(a), rows = [];
    rows.push(["Bar night", a.name], ["Archived", dateTime(a.t)], ["Archived by", a.by],
      ["Orders", t.orders], ["Crossed out", t.crossed], ["Bar should have taken", t.taken],
      ["Changed prices", t.changedCount], ["Under the locked price", t.changedUnder],
      ["Promo orders", t.freeCount], ["Promo worth", t.freeValue],
      ["Package orders", t.packageCount], ["Package worth", t.packageValue],
      ["Missing money", s.lost == null ? "not counted" : s.lost],
      ["Paper slips never entered", slips.length ? slips.join(" ") : "none"], []);
    rows.push(["PACKAGES BY NAME"], ["Name", "What it got", "Worth"]);
    packsOf(a).forEach(function (p) { rows.push([p.name, p.lines.join(", "), p.worth]); });
    rows.push([], ["SHOTS AND MIXED DRINKS PILE"], ["Liquor", "Shot size oz", "Shot price", "Started bottles", "Shots sold", "Mixed drinks sold", "Ounces sold", "Should be left oz", "Counted oz", "Missing oz", "Missing money"]);
    a.items.forEach(function (i) {
      if (i.kind !== "liquor" || !i.shot) return;
      var p = C.shotPile(a, i.id), m = C.missingMoney(a, i.id);
      rows.push([i.name, C.shotOz(i), i.shotPrice == null ? "not set" : i.shotPrice, p.startBottles, p.shots, p.mixed, p.recorded, p.should, p.counted == null ? "not counted" : p.counted, p.missing == null ? "not counted" : p.missing, m == null ? "" : m]);
    });
    rows.push([], ["BOTTLE SALES PILE"], ["Liquor", "Bottle price", "Started", "Out", "Should be left", "Counted", "Missing"]);
    a.items.forEach(function (i) {
      if (i.kind !== "liquor" || !i.btl) return;
      var p = C.bottlePile(a, i.id);
      rows.push([i.name, i.bottlePrice == null ? "not set" : i.bottlePrice, p.start, p.out, p.should, p.counted == null ? "not counted" : p.counted, p.missing == null ? "not counted" : p.missing]);
    });
    rows.push([], ["EXTRAS AND CHASERS"], ["Item", "Started", "Sold", "In mixed drinks", "Should be left", "Counted", "Missing"]);
    a.items.forEach(function (i) {
      if (i.kind !== "extra" && i.kind !== "chaser") return;
      var p = C.unitPile(a, i.id);
      rows.push([i.name, p.tracked ? p.start : "unknown", p.out, p.mixedWith, p.tracked ? p.should : "unknown", p.counted == null ? "not counted" : p.counted, p.missing == null ? "" : p.missing]);
    });
    rows.push([], ["ORDERS"], ["Order", "Time", "Entered by", "What", "Paid how", "Name on package or promo", "Locked price", "Charged", "Changed price", "Late slip", "Crossed out", "Reason"]);
    a.orders.forEach(function (o) {
      o.lines.forEach(function (l, n) {
        var first = n === 0, lp = C.lineLocked(a, l);
        rows.push([o.no, dateTime(o.t), o.who, lineText(l, a), payWord(o), payName(o), lp == null ? "not set" : lp,
          first ? (o.void ? 0 : C.orderCharged(a, o)) : "", first && o.changed != null ? o.changed : "", o.late ? o.slip : "", o.void ? "yes" : "", o.void ? o.void.reason : ""]);
      });
    });
    return "\ufeff" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n";
  }
  function nightFile(a) {
    var d = new Date(a.t), p = function (n) { return (n < 10 ? "0" : "") + n; };
    var slug = String(a.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "night";
    return "bar-night-" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "-" + slug + ".csv";
  }

  /* Export: the phone's own share sheet when it can take a file (save, send, AirDrop), otherwise a download. */
  function exportNight(a) {
    var text = nightCsv(a), name = nightFile(a), blob;
    try { blob = new Blob([text], { type: "text/csv" }); } catch (e) { ui.showText = a.id; render(); return; }
    try {
      var file = new File([blob], name, { type: "text/csv" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: a.name }).catch(function () {}); return; }
    } catch (e) {}
    try {
      var u = URL.createObjectURL(blob), el = document.createElement("a");
      el.href = u; el.download = name; el.style.display = "none";
      document.body.appendChild(el); el.click(); document.body.removeChild(el);
      setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 60000);
    } catch (e) { ui.showText = a.id; render(); }
  }

  function nightCard(a) {
    var s = nightSum(a), t = s.t;
    return '<div class="nrow night" data-night="' + h(a.id) + '"><h3>' + h(a.name) + '</h3><p class="hint">Archived ' + h(dateTime(a.t)) + " by " + h(a.by) + "</p><dl>" +
      fig("Orders", t.orders + (t.crossed ? " <small>(" + t.crossed + " crossed out)</small>" : "")) +
      fig("Bar should have taken", money(t.taken)) +
      fig("Promo", t.freeCount + (t.freeCount ? " <small>worth " + money(t.freeValue) + "</small>" : "")) +
      fig("Packages", t.packageCount + (t.packageCount ? " <small>worth " + money(t.packageValue) + "</small>" : "")) +
      fig("Missing", s.lost == null ? "Not counted" : money(s.lost), s.lost == null ? "is-dim" : s.lost > 0 ? "is-bad" : "is-ok") + "</dl>" +
      '<div class="stack"><button class="btn btn-wide" data-act="export" data-id="' + h(a.id) + '">Export</button>' +
      '<button class="btn btn-wide" data-act="sendtext" data-id="' + h(a.id) + '">' + (navigator.share ? "Send as text" : "Show as text") + "</button></div>" +
      (String(ui.showText) === String(a.id) ? '<textarea class="outtext" readonly rows="14" aria-label="The saved night as text">' + h(nightText(a)) + "</textarea>" : "") +
      "</div>";
  }

  function savedNightsHtml() {
    var list = loadArchives(), live = state.orders.filter(function (o) { return !o.void; }).length;
    return '<h2 class="h">Archive this night</h2>' +
      '<p class="hint">Saves every order and the bottle counts as one saved night, then clears the orders and counts for a clean start. The stock and the prices stay exactly as they are. Nothing is deleted.</p>' +
      '<label class="field" for="in-night"><span>Name of the night</span><span class="field-row"><input id="in-night" data-in="nightName" autocomplete="off" value="' + h(ui.nightName != null ? ui.nightName : state.party) + '">' + mic("in-night") + "</span></label>" +
      (ui.err ? '<p class="err" role="alert">' + h(ui.err) + "</p>" : "") +
      '<button class="big big-save" data-act="archive"><span>' + (ui.confirm === "archive" ? "Tap again to archive" : "Archive") + "</span><small>" + plural(live, "order", "orders") + " tonight</small></button>" +
      '<h2 class="h">Saved nights</h2>' + (list.length ? list.map(nightCard).join("") : '<p class="empty">No saved nights yet.</p>') +
      '<p class="hint">Saved nights are kept on this device only. Export each one to keep a copy somewhere else.</p>';
  }

  /* ---------- picking up a newer version ----------
     A phone keeps a copy of a page and can go on showing an old one. The hosted page carries a version stamp,
     and a tiny version file sits beside it. When they differ, the page reopens itself at the new version.
     An order being entered is never interrupted: then a banner offers the update instead. */

  function metaOf(name) { var m = document.querySelector('meta[name="' + name + '"]'); return m ? m.getAttribute("content") || "" : ""; }
  var VERSION = metaOf("app-version") || "dev", BUILT = metaOf("app-built");

  function verLine() {
    return VERSION === "dev" ? "" : '<p class="hint center" id="ver">Version of ' + h(BUILT) + "</p>";
  }
  function goVersion(v) { location.replace(location.pathname + "?v=" + encodeURIComponent(v)); }
  function checkVersion() {
    if (VERSION === "dev" || !window.fetch || location.protocol.indexOf("http") !== 0) return;
    try {
      fetch("version.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || !j.v || j.v === VERSION) return;
        if (location.search.indexOf("v=" + j.v) >= 0) return; /* already asked for it once: never loop */
        var busy = ui.draft && ui.draft.lines && ui.draft.lines.length;
        if (busy || ui.view !== "home") { if (ui.update !== j.v) { ui.update = j.v; if (ui.view === "home") render(); } return; }
        goVersion(j.v);
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkVersion(); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) checkVersion(); });

  /* ---------- start ---------- */

  /* Older iPhones (before iOS 14.5) cannot space the items of a row with gap. Find out, and let the CSS cope. */
  function checkGap() {
    try {
      var t = document.createElement("div");
      t.style.display = "flex"; t.style.flexDirection = "column"; t.style.rowGap = "1px"; t.style.position = "absolute"; t.style.visibility = "hidden";
      t.appendChild(document.createElement("div")); t.appendChild(document.createElement("div"));
      document.body.appendChild(t);
      var ok = t.scrollHeight === 1;
      document.body.removeChild(t);
      if (!ok) document.documentElement.className += " no-gap";
    } catch (e) {}
  }

  function start(d) {
    checkGap();
    state = (d && d.state ? migrate(d.state) : null) || loadLocal() || defaults(true);
    if (d && d.ui) for (var k in d.ui) ui[k] = d.ui[k];
    save(); render(); wireMic(); checkVersion();
    var hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(function () { return { state: state, ui: ui }; });
  }

  var hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
