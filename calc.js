/* Bar tracker counting rules.
   No screen code lives here, so the numbers can be tested on their own (see test/calc.test.js).
   Everything poured is counted in ounces, because drinks are not all one size.
   One 750 ml bottle is counted as 24 ounces of pours: 16 mixed drinks at 1.5 oz, or 12 shots at 2 oz.
   A mixed drink is always 1.5 oz. A shot is 2 oz, house or named. The shot size is a setting kept on each
   liquor (2 oz or 1.5 oz), so it can be dropped back to 1.5 oz without touching this file.
   A double shot is two shots. */
(function (root) {
  "use strict";

  var OZ_PER_BOTTLE = 24;
  var MIXED_OZ = 1.5;
  var DEFAULT_SHOT_OZ = 2;

  function item(s, id) {
    for (var i = 0; i < s.items.length; i++) if (s.items[i].id === id) return s.items[i];
    return null;
  }

  function liveOrders(s) {
    return s.orders.filter(function (o) { return !o.void; });
  }

  function shotOz(it) { return it && it.shotOz ? it.shotOz : DEFAULT_SHOT_OZ; }

  /* Ounces of liquor one line of an order uses. */
  function lineOz(s, l) {
    if (l.type === "shot") return l.qty * (l.dbl ? 2 : 1) * shotOz(item(s, l.item));
    if (l.type === "mixed") return l.qty * MIXED_OZ;
    return 0;
  }

  /* How many drinks of one size fit in so many ounces. */
  function serves(oz, size) { return Math.floor(oz / size + 1e-9); }

  function sumLines(s, fn) {
    var n = 0;
    liveOrders(s).forEach(function (o) {
      o.lines.forEach(function (l) { n += fn(l) || 0; });
    });
    return n;
  }

  function recordedOz(s, id) {
    return sumLines(s, function (l) { return l.item === id ? lineOz(s, l) : 0; });
  }

  /* Shots sold (a double counts as two) and mixed drinks sold, of one liquor. */
  function shotsSold(s, id) {
    return sumLines(s, function (l) { return l.type === "shot" && l.item === id ? l.qty * (l.dbl ? 2 : 1) : 0; });
  }
  function mixedSold(s, id) {
    return sumLines(s, function (l) { return l.type === "mixed" && l.item === id ? l.qty : 0; });
  }

  function bottlesOut(s, id) {
    return sumLines(s, function (l) { return l.type === "bottle" && l.item === id ? l.qty : 0; });
  }

  function unitsOut(s, id) {
    return sumLines(s, function (l) {
      return (l.type === "extra" || l.type === "chaser") && l.item === id ? l.qty : 0;
    });
  }

  function mixedWith(s, id) {
    return sumLines(s, function (l) { return l.type === "mixed" && l.chaser === id ? l.qty : 0; });
  }

  /* The locked price of one line. null means a price in it has not been set yet. */
  function lineLocked(s, l) {
    var it = item(s, l.item);
    if (!it) return null;
    if (l.type === "shot") {
      if (it.shotPrice == null) return null;
      return it.shotPrice * (l.dbl ? 2 : 1) * l.qty;
    }
    if (l.type === "mixed") return s.prices.mixed == null ? null : s.prices.mixed * l.qty;
    if (l.type === "bottle") return it.bottlePrice == null ? null : it.bottlePrice * l.qty;
    if (l.type === "chaser") return s.prices.chaser == null ? null : s.prices.chaser * l.qty;
    if (l.type === "extra") return it.price == null ? null : it.price * l.qty;
    return null;
  }

  function orderLocked(s, o) {
    var total = 0;
    for (var i = 0; i < o.lines.length; i++) {
      var p = lineLocked(s, o.lines[i]);
      if (p == null) return null;
      total += p;
    }
    return total;
  }

  /* What the bar should have taken for this order. The tracker never takes money:
     this is the figure the cash and card totals get compared with. */
  function orderCharged(s, o) {
    if (o.pay !== "paid") return 0;
    if (o.changed != null) return o.changed;
    return orderLocked(s, o) || 0;
  }

  /* The pile poured from: shots and mixed drinks. */
  function shotPile(s, id) {
    var it = item(s, id);
    var start = (it && it.shot ? it.shot : 0) * OZ_PER_BOTTLE;
    var recorded = recordedOz(s, id);
    var c = s.count && s.count[id];
    var counted = c && (c.full != null || c.q != null)
      ? (c.full || 0) * OZ_PER_BOTTLE + (c.q || 0) * (OZ_PER_BOTTLE / 4)
      : null;
    var should = start - recorded;
    return {
      startBottles: it && it.shot ? it.shot : 0,
      startOz: start,
      recorded: recorded,
      shots: shotsSold(s, id),
      mixed: mixedSold(s, id),
      should: should,
      counted: counted,
      missing: counted == null ? null : should - counted
    };
  }

  /* The pile sold whole: bottle sales, package bottles and free bottles. */
  function bottlePile(s, id) {
    var it = item(s, id);
    var start = it && it.btl ? it.btl : 0;
    var out = bottlesOut(s, id);
    var c = s.count && s.count[id];
    var counted = c && c.btl != null ? c.btl : null;
    return {
      start: start,
      out: out,
      should: start - out,
      counted: counted,
      missing: counted == null ? null : start - out - counted
    };
  }

  /* Chasers and extras counted as single units. units == null means nobody counted them in. */
  function unitPile(s, id) {
    var it = item(s, id);
    var tracked = it && it.units != null;
    var out = unitsOut(s, id);
    var c = s.count && s.count[id];
    var counted = c && c.units != null ? c.units : null;
    return {
      tracked: !!tracked,
      start: tracked ? it.units : null,
      out: out,
      should: tracked ? it.units - out : null,
      counted: counted,
      missing: tracked && counted != null ? it.units - out - counted : null,
      mixedWith: mixedWith(s, id)
    };
  }

  function totals(s) {
    var t = {
      orders: 0, crossed: 0, late: 0, taken: 0,
      changedCount: 0, changedUnder: 0,
      freeCount: 0, freeValue: 0,
      packageCount: 0, packageValue: 0
    };
    s.orders.forEach(function (o) {
      if (o.void) { t.crossed++; return; }
      t.orders++;
      if (o.late) t.late++;
      var locked = orderLocked(s, o) || 0;
      t.taken += orderCharged(s, o);
      if (o.pay === "paid" && o.changed != null) {
        t.changedCount++;
        t.changedUnder += locked - o.changed;
      }
      if (o.pay === "free") { t.freeCount++; t.freeValue += locked; }
      if (o.pay === "package") { t.packageCount++; t.packageValue += locked; }
    });
    return t;
  }

  /* Paper slips are numbered 1, 2, 3... Any number up to the highest one used
     that was never entered is a missing slip. */
  function missingSlips(s) {
    var seen = {}, max = s.slipsUsed || 0;
    liveOrders(s).forEach(function (o) {
      if (o.late && o.slip) { seen[o.slip] = true; if (o.slip > max) max = o.slip; }
    });
    var out = [];
    for (var n = 1; n <= max; n++) if (!seen[n]) out.push(n);
    return out;
  }

  /* What the pile lost in money, as shots of that liquor at its shot price. null when it cannot be said. */
  function missingMoney(s, id) {
    var p = shotPile(s, id), it = item(s, id);
    if (p.missing == null || !it || it.shotPrice == null) return null;
    return Math.round(p.missing / shotOz(it) * it.shotPrice * 100) / 100;
  }

  /* 7.5 -> "7.5", 6 -> "6". */
  function ozNum(oz) { return String(Math.round(oz * 100) / 100); }

  /* 60 ounces -> "2 bottles + 12 oz". */
  function ozText(oz) {
    var neg = oz < 0, a = Math.abs(oz);
    var b = Math.floor(a / OZ_PER_BOTTLE + 1e-9), r = Math.round((a - b * OZ_PER_BOTTLE) * 100) / 100, parts = [];
    if (b) parts.push(b + (b === 1 ? " bottle" : " bottles"));
    if (r || !b) parts.push(ozNum(r) + " oz");
    return (neg ? "over by " : "") + parts.join(" + ");
  }

  var api = {
    OZ_PER_BOTTLE: OZ_PER_BOTTLE, MIXED_OZ: MIXED_OZ, DEFAULT_SHOT_OZ: DEFAULT_SHOT_OZ,
    item: item, liveOrders: liveOrders, shotOz: shotOz, lineOz: lineOz, serves: serves,
    recordedOz: recordedOz, shotsSold: shotsSold, mixedSold: mixedSold, bottlesOut: bottlesOut, unitsOut: unitsOut, mixedWith: mixedWith,
    lineLocked: lineLocked, orderLocked: orderLocked, orderCharged: orderCharged,
    shotPile: shotPile, bottlePile: bottlePile, unitPile: unitPile,
    totals: totals, missingSlips: missingSlips, missingMoney: missingMoney, ozNum: ozNum, ozText: ozText
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BarCalc = api;
})(typeof self !== "undefined" ? self : this);
