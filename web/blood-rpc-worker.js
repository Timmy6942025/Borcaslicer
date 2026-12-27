// Blood RPC worker (BORC-89): owns a Blood libslic3r wasm instance and executes the heavy
// bridge calls (session create/upload/step/result/export, support preview, preset index,
// convex hull, G-code processing) off the page's main thread. The main thread's async bridge
// wrappers (patched into orcaslicer.js by tools/embed.mjs) post {type:"call", id, op, args}
// and await the reply; the wasm stack suspends via JSPI while the worker computes, so the
// page stays responsive (no "Page unresponsive" dialog) during slicing and export.
"use strict";

var E = null;
var initError = null;
var lastErr = null;

function alloc(n, align) {
  return E.blood_alloc(n >>> 0, (align || 16) >>> 0) >>> 0;
}
function free(p, n) {
  if (p) { try { E.blood_free(p >>> 0, n >>> 0); } catch (e) {} }
}
function view() { return new Uint8Array(E.memory.buffer); }
function upload(bytes) {
  var n = bytes ? bytes.length >>> 0 : 0;
  var p = alloc(n || 1, 16);
  if (!p) return 0;
  if (n) view().set(bytes, p);
  return p;
}
function callWithPayload(name, sid, bytes) {
  var fn = E[name];
  if (typeof fn !== "function") return -10;
  var n = bytes ? bytes.length >>> 0 : 0;
  var p = upload(bytes);
  if (!p) return -2;
  var r;
  try { r = fn(sid, p, n) | 0; }
  catch (err) { free(p, n); return -11; }
  free(p, n);
  return r;
}
function callWithArray(name, sid, bytes) {
  var fn = E[name];
  if (typeof fn !== "function") return -10;
  var n = bytes ? bytes.length >>> 0 : 0;
  var p = upload(bytes);
  if (!p) return -2;
  var r;
  try { r = fn(sid, p, (n / 4) >>> 0) | 0; }
  catch (err) { lastErr = name + ": " + String((err && err.stack) || err); r = -11; }
  free(p, n);
  return r;
}
function callSimple(name, sid) {
  var fn = E[name];
  if (typeof fn !== "function") return -10;
  try { return fn(sid) | 0; } catch (err) { lastErr = name + ": " + String((err && err.stack) || err); return -11; }
}
// NEED_SPACE protocol (orca_session_step / orca_session_result / orca_support_preview):
// returns { res, ptr, cap } with the output buffer still allocated (caller copies + frees).
function callOut(name, args, initialCap) {
  var fn = E[name];
  if (typeof fn !== "function") return { res: -10, ptr: 0, cap: 0 };
  var cap = Math.max(initialCap >>> 0, 4096);
  var ptr = alloc(cap, 16);
  if (!ptr) return { res: -2, ptr: 0, cap: 0 };
  var res = 0;
  for (var attempt = 0; attempt < 4; attempt++) {
    try { res = fn.apply(null, args.concat([ptr, cap])) >>> 0; }
    catch (err) { lastErr = name + ": " + String((err && err.stack) || err); free(ptr, cap); return { res: -11, ptr: 0, cap: 0 }; }
    if (res !== 0xFFFFFFFE) break;
    var need = 0;
    if (name === "orca_session_step" || name === "orca_session_result") need = E.orca_session_last_need(args[0]) >>> 0;
    else if (name === "orca_support_preview" && typeof E.orca_support_preview_last_need === "function") need = E.orca_support_preview_last_need() >>> 0;
    if (need === 0) break;
    free(ptr, cap);
    cap = Math.max(need, cap * 2);
    ptr = alloc(cap, 16);
    if (!ptr) return { res: -2, ptr: 0, cap: 0 };
  }
  return { res: res, ptr: ptr, cap: cap };
}
// Grow-on-demand protocol (return value is the required output size when > cap).
function callGrow(name, args, initialCap, maxAttempts) {
  var fn = E[name];
  if (typeof fn !== "function") return { res: -10, ptr: 0, cap: 0 };
  var cap = Math.max(initialCap >>> 0, 4096);
  var ptr = alloc(cap, 16);
  if (!ptr) return { res: -2, ptr: 0, cap: 0 };
  var res = 0;
  var attempts = maxAttempts || 4;
  for (var attempt = 0; attempt < attempts; attempt++) {
    try { res = fn.apply(null, args.concat([ptr, cap])) >>> 0; }
    catch (err) { free(ptr, cap); return { res: -11, ptr: 0, cap: 0 }; }
    if (res <= cap) break;
    free(ptr, cap);
    cap = res;
    ptr = alloc(cap, 16);
    if (!ptr) return { res: -2, ptr: 0, cap: 0 };
  }
  return { res: res, ptr: ptr, cap: cap };
}
function takeBytes(out, maxBytes) {
  var res = out.res;
  var bytes = null;
  if (!(res & 0x80000000) && out.ptr) {
    var len = Math.min(res, maxBytes === undefined ? res : maxBytes);
    if (len > 0) bytes = new Uint8Array(E.memory.buffer, out.ptr, len).slice();
  }
  if (out.ptr) free(out.ptr, out.cap);
  return bytes;
}
function needSpaceResult(out, sid) {
  if (out.res === 0xFFFFFFFE) {
    var need = (E.orca_session_last_need(sid) >>> 0);
    return { res: need === 0 ? -2 : -7 };
  }
  return null;
}

var OPS = {
  session_create: function (config, runtime) {
    if (typeof E.orca_session_create !== "function") return { res: -10 };
    var cl = config ? config.length >>> 0 : 0, rl = runtime ? runtime.length >>> 0 : 0;
    var cp = upload(config), rp = upload(runtime);
    if (!cp || (rl && !rp)) { free(cp, cl); free(rp, rl); return { res: -2 }; }
    var r = -10;
    try { r = E.orca_session_create(cp, cl, rp, rl) | 0; } catch (err) { r = -11; }
    free(cp, cl); free(rp, rl);
    return { res: r };
  },
  session_set_runtime: function (sid, runtime) { return { res: callWithPayload("orca_session_set_runtime", sid, runtime) }; },
  begin_object: function (sid, desc) { return { res: callWithPayload("orca_session_begin_object", sid, desc) }; },
  begin_volume: function (sid, desc) { return { res: callWithPayload("orca_session_begin_volume", sid, desc) }; },
  volume_vertices: function (sid, bytes) { return { res: callWithArray("orca_session_volume_vertices", sid, bytes) }; },
  volume_indices: function (sid, bytes) { return { res: callWithArray("orca_session_volume_indices", sid, bytes) }; },
  volume_paint: function (sid, kind, bytes) {
    var fn = E.orca_session_volume_paint;
    if (typeof fn !== "function") return { res: -10 };
    var n = bytes ? bytes.length >>> 0 : 0;
    var p = upload(bytes);
    if (!p) return { res: -2 };
    var r;
    try { r = fn(sid, kind >>> 0, p, n) | 0; } catch (err) { r = -11; }
    free(p, n);
    return { res: r };
  },
  end_volume: function (sid) { return { res: callSimple("orca_session_end_volume", sid) }; },
  add_instance: function (sid, desc) { return { res: callWithPayload("orca_session_add_instance", sid, desc) }; },
  end_object: function (sid) { return { res: callSimple("orca_session_end_object", sid) }; },
  prepare: function (sid) { return { res: callSimple("orca_session_prepare", sid) }; },
  export_begin: function (sid, opts) { return { res: callWithPayload("orca_session_export_begin", sid, opts) }; },
  step: function (sid) {
    if (typeof E.orca_session_step !== "function") return { res: -10 };
    var out = callOut("orca_session_step", [sid], 256 * 1024);
    if (out.res === -11 || out.res === -2 || out.res === -10) return { res: out.res };
    var ns = needSpaceResult(out, sid);
    if (ns) { if (out.ptr) free(out.ptr, out.cap); return ns; }
    var res = out.res;
    if (res & 0x80000000) {
      var errLen = 0;
      if (out.ptr) {
        var hdr = new Uint8Array(E.memory.buffer, out.ptr, 8);
        errLen = (hdr[4] | (hdr[5] << 8) | (hdr[6] << 16) | (hdr[7] << 24)) >>> 0;
        if (errLen > out.cap - 8) errLen = 0;
      }
      var ev = null;
      if (errLen > 0 && out.ptr) ev = new Uint8Array(E.memory.buffer, out.ptr, 8 + errLen).slice();
      if (out.ptr) free(out.ptr, out.cap);
      return { res: res | 0, ev: ev };
    }
    var bytes = null;
    if (res > 0 && out.ptr) bytes = new Uint8Array(E.memory.buffer, out.ptr, res).slice();
    if (out.ptr) free(out.ptr, out.cap);
    return { res: res === 0 ? 0 : 1, ev: bytes };
  },
  result: function (sid, outCap) {
    if (typeof E.orca_session_result !== "function") return { res: -10 };
    var oc = outCap >>> 0;
    var out = callOut("orca_session_result", [sid], Math.max(oc, 1024 * 1024));
    if (out.res === -11 || out.res === -2 || out.res === -10) return { res: out.res };
    var ns = needSpaceResult(out, sid);
    if (ns) { if (out.ptr) free(out.ptr, out.cap); return ns; }
    var res = out.res;
    if (res & 0x80000000) { if (out.ptr) free(out.ptr, out.cap); return { res: res | 0 }; }
    var data = takeBytes(out, oc);
    return { res: res | 0, data: data };
  },
  destroy: function (sid) {
    if (typeof E.orca_session_destroy === "function") { try { E.orca_session_destroy(sid); } catch (err) {} }
    return { res: 0 };
  },
  cancel: function (sid) {
    if (typeof E.orca_session_cancel === "function") { try { E.orca_session_cancel(sid); } catch (err) {} }
    return { res: 0 };
  },
  progress64: function (sid) {
    if (typeof E.orca_session_progress !== "function") return { res: "0" };
    try { return { res: BigInt.asUintN(64, E.orca_session_progress(sid)).toString() }; }
    catch (err) { return { res: "0" }; }
  },
  support_preview: function (config, runtime, desc, verts, idx, paint, outCap) {
    if (typeof E.orca_support_preview !== "function") return { res: -10 };
    var cl = config ? config.length >>> 0 : 0, rl = runtime ? runtime.length >>> 0 : 0, dl = desc ? desc.length >>> 0 : 0;
    var vc = verts ? verts.length >>> 0 : 0, ic = idx ? idx.length >>> 0 : 0, pl = paint ? paint.length >>> 0 : 0;
    var cp = upload(config), rp = upload(runtime), dp = upload(desc);
    var vp = upload(verts), ip = upload(idx), pp = upload(paint);
    var out = callOut("orca_support_preview", [cp, cl, rp, rl, dp, dl, vp, vc, ip, ic, pp, pl], Math.max(outCap >>> 0, 1024 * 1024));
    var r = out.res;
    if (r === 0xFFFFFFFE) {
      var need = 0;
      if (typeof E.orca_support_preview_last_need === "function") need = E.orca_support_preview_last_need() >>> 0;
      r = need === 0 ? -2 : -7;
    } else if (!(r & 0x80000000)) {
      var n = Math.min(r, outCap >>> 0);
      var data = (out.ptr && n > 0) ? new Uint8Array(E.memory.buffer, out.ptr, n).slice() : null;
      if (out.ptr) free(out.ptr, out.cap);
      free(cp, cl); free(rp, rl); free(dp, dl); free(vp, vc); free(ip, ic); free(pp, pl);
      return { res: r | 0, data: data };
    } else {
      r = r | 0;
    }
    if (out.ptr) free(out.ptr, out.cap);
    free(cp, cl); free(rp, rl); free(dp, dl); free(vp, vc); free(ip, ic); free(pp, pl);
    return { res: r };
  },
  preset_index_available: function () {
    return { res: typeof E.orca_preset_index_build === "function" ? 1 : 0 };
  },
  preset_index_build: function (payload, outCap) {
    if (typeof E.orca_preset_index_build !== "function") return { res: -10 };
    var n = payload ? payload.length >>> 0 : 0;
    var pptr = upload(payload);
    if (!pptr) return { res: -2 };
    var oc = outCap >>> 0;
    var out = callGrow("orca_preset_index_build", [pptr, n], Math.max(oc, 4096), 4);
    free(pptr, n);
    if (out.res === 0xFFFFFFFF) { if (out.ptr) free(out.ptr, out.cap); return { res: -4 }; }
    if (out.res === -11 || out.res === -2 || out.res === -10) { if (out.ptr) free(out.ptr, out.cap); return { res: out.res }; }
    var data = takeBytes(out, oc);
    return { res: out.res | 0, data: data };
  },
  convex_hull: function (pts, ptCount, outCap) {
    if (typeof E.orca_convex_hull !== "function") return { res: -10 };
    var n = pts ? pts.length >>> 0 : 0;
    var pptr = upload(pts);
    if (!pptr) return { res: -2 };
    var oc = outCap >>> 0;
    var out = callGrow("orca_convex_hull", [pptr, ptCount >>> 0], Math.max(oc, 4096), 4);
    free(pptr, n);
    if (out.res === 0xFFFFFFFF) { if (out.ptr) free(out.ptr, out.cap); return { res: -5 }; }
    if (out.res === -11 || out.res === -2 || out.res === -10) { if (out.ptr) free(out.ptr, out.cap); return { res: out.res }; }
    var data = takeBytes(out, oc);
    return { res: out.res | 0, data: data };
  },
  gcode_process: function (config, gcode, opts, outCap) {
    if (typeof E.orca_gcode_process !== "function") return { res: -10 };
    var cl = config ? config.length >>> 0 : 0, gl = gcode ? gcode.length >>> 0 : 0, ol = opts ? opts.length >>> 0 : 0;
    var cp = upload(config), gp = upload(gcode), op = upload(opts);
    if (!cp || !gp || !op) { free(cp, cl); free(gp, gl); free(op, ol); return { res: -2 }; }
    var oc = outCap >>> 0;
    var out = callGrow("orca_gcode_process", [cp, cl, gp, gl, op, ol], Math.max(oc, 1024 * 1024), 4);
    free(cp, cl); free(gp, gl); free(op, ol);
    if (out.res === -11 || out.res === -2 || out.res === -10) { if (out.ptr) free(out.ptr, out.cap); return { res: out.res }; }
    if (out.res > out.cap) { if (out.ptr) free(out.ptr, out.cap); return { res: -2 }; }
    var data = takeBytes(out, oc);
    return { res: out.res | 0, data: data };
  },
  gcode_reserved: function (gcode, maxCount, isBbl, outCap) {
    if (typeof E.orca_gcode_contains_reserved_tags !== "function") return { res: -10 };
    var gl = gcode ? gcode.length >>> 0 : 0;
    var gp = upload(gcode);
    if (!gp) return { res: -2 };
    var oc = outCap >>> 0;
    var out = callGrow("orca_gcode_contains_reserved_tags", [gp, gl, maxCount >>> 0, isBbl >>> 0], Math.max(oc, 4096), 4);
    free(gp, gl);
    if (out.res === -11 || out.res === -2 || out.res === -10) { if (out.ptr) free(out.ptr, out.cap); return { res: out.res }; }
    if (out.res > out.cap) { if (out.ptr) free(out.ptr, out.cap); return { res: -2 }; }
    var data = takeBytes(out, oc);
    return { res: out.res | 0, data: data };
  },
  gcode_thumb_list: function (s, ext, outCap) {
    if (typeof E.orca_gcode_thumbnail_list !== "function") return { res: -10 };
    var sl = s ? s.length >>> 0 : 0, el = ext ? ext.length >>> 0 : 0;
    var sp = upload(s), ep = upload(ext);
    if (!sp || !ep) { free(sp, sl); free(ep, el); return { res: -2 }; }
    var oc = outCap >>> 0;
    var out = callGrow("orca_gcode_thumbnail_list", [sp, sl, ep, el], Math.max(oc, 4096), 4);
    free(sp, sl); free(ep, el);
    if (out.res === -11 || out.res === -2 || out.res === -10) { if (out.ptr) free(out.ptr, out.cap); return { res: out.res }; }
    if (out.res > out.cap) { if (out.ptr) free(out.ptr, out.cap); return { res: -2 }; }
    var data = takeBytes(out, oc);
    return { res: out.res | 0, data: data };
  },
  call_op: function (name, op, payload, config, outCap) {
    if (typeof E[name] !== "function") return { res: -10 };
    var pn = payload ? payload.length >>> 0 : 0, cn = config ? config.length >>> 0 : 0;
    var pptr = upload(payload), cptr = upload(config);
    if (!pptr || !cptr) { free(pptr, pn); free(cptr, cn); return { res: -2 }; }
    var oc = outCap >>> 0;
    var cap = Math.max(oc, 4096);
    var optr = alloc(cap, 16);
    if (!optr) { free(pptr, pn); free(cptr, cn); return { res: -2 }; }
    var res = 0;
    try { res = E[name](op >>> 0, pptr, pn, cptr, cn, optr, cap) >>> 0; }
    catch (err) { res = 0xFFFFFFF5; }
    free(pptr, pn); free(cptr, cn);
    if (res === 0xFFFFFFFF) { free(optr, cap); return { res: -4 }; }
    if (res === 0xFFFFFFF5) { free(optr, cap); return { res: -11 }; }
    var data = (outCap && res && res <= oc) ? new Uint8Array(E.memory.buffer, optr, res).slice() : null;
    free(optr, cap);
    return { res: res | 0, data: data };
  },
};

self.onmessage = function (ev) {
  var m = ev.data || {};
  if (m.type === "init") {
    try {
      var mod = m.module || new WebAssembly.Module(m.bytes);
      E = new WebAssembly.Instance(mod, {}).exports;
      if (typeof E.__wasm_call_ctors === "function") E.__wasm_call_ctors();
      if (!m.module) self.postMessage({ type: "module", module: mod });
      self.postMessage({ type: "ready" });
    } catch (err) {
      initError = String((err && err.stack) || err);
      self.postMessage({ type: "init-error", error: initError });
    }
    return;
  }
  if (m.type === "call") {
    var out;
    try {
      if (!E) throw new Error("blood worker not initialized" + (initError ? ": " + initError : ""));
      var fn = OPS[m.op];
      if (!fn) throw new Error("unknown blood op " + m.op);
      lastErr = null;
      out = fn.apply(null, m.args || []);
      if (!out || typeof out !== "object") out = { res: out | 0 };
      if (out.res === -11 && lastErr && !out.error) out.error = lastErr;
    } catch (err) {
      out = { res: -11, error: String((err && err.stack) || err) };
    }
    var transfers = [];
    if (out.data && out.data.buffer) transfers.push(out.data.buffer);
    if (out.ev && out.ev.buffer) transfers.push(out.ev.buffer);
    self.postMessage({ type: "reply", id: m.id, result: out }, transfers);
  }
};
