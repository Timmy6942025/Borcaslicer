// orca_blood_bridge.js (--js-library)
// C-callable bridge between PrintBlood.cpp and the Blood wasm instance of this realm.
// Every function copies payloads between the GUI module's HEAPU8 and Blood scratch buffers
// (blood_alloc/blood_free), refreshes views after any call that can grow Blood memory, and maps
// missing Blood exports to ORCA_E_UNSUPPORTED (-10) and traps to ORCA_E_TRAP (-11).
//
// The Blood wasm exports the full orca_session_* ABI (see include/orca_slicer_abi.h).
addToLibrary({
  $orcaBloodBridge: {
    E_INVALID_ARG: -1,
    E_OOM: -2,
    E_CANCELLED: -3,
    E_BAD_CONFIG: -4,
    E_BAD_MODEL: -5,
    E_BAD_STATE: -6,
    E_NEED_SPACE: -7,
    E_UNSUPPORTED: -10,
    E_TRAP: -11,
    NEED_SPACE_U32: 0xFFFFFFFE,
    api: function () { return Module.__orcaBlood || null; },
    exports: function () { var b = this.api(); return b ? b.exports() : null; },
    // Copy len bytes from GUI HEAPU8[src..] into a fresh Blood scratch allocation; returns ptr (0 on failure).
    upload: function (src, len) {
      var b = this.api();
      if (!b) return 0;
      var n = len >>> 0;
      var ptr = b.alloc(n || 1, 16);
      if (!ptr) return 0;
      if (n) {
        var view = b.view(); // fresh view after blood_alloc (it may grow Blood memory)
        view.set(HEAPU8.subarray(src >>> 0, (src >>> 0) + n), ptr);
      }
      return ptr;
    },
    release: function (ptr, len) {
      var b = this.api();
      if (b && ptr) b.free(ptr, (len >>> 0) || 1);
    },
    // Call a Blood export with a (ptr, len) payload copied from GUI memory.
    callWithPayload: function (name, sid, src, len) {
      var b = this.api();
      if (!b) return this.E_UNSUPPORTED;
      var e = b.exports();
      if (!e) return this.E_UNSUPPORTED;
      var fn = e[name];
      if (typeof fn !== "function") return this.E_UNSUPPORTED;
      var n = len >>> 0;
      var ptr = this.upload(src, n);
      if (!ptr) return this.E_OOM;
      var r;
      try { r = fn(sid, ptr, n); }
      catch (err) {
        b.state.lastTrap = String((err && err.stack) || err);
        console.error("[orca-blood] trap in " + name + ": " + b.state.lastTrap);
        r = this.E_TRAP;
      }
      this.release(ptr, n);
      return r | 0;
    },
    // Call a Blood export with a (ptr, count) array payload copied from GUI memory (vertices / indices).
    callWithArray: function (name, sid, src, count) {
      var b = this.api();
      if (!b) return this.E_UNSUPPORTED;
      var e = b.exports();
      if (!e) return this.E_UNSUPPORTED;
      var fn = e[name];
      if (typeof fn !== "function") return this.E_UNSUPPORTED;
      var n = count >>> 0;
      var bytes = n * 4;
      var ptr = this.upload(src, bytes);
      if (!ptr) return this.E_OOM;
      var r;
      try { r = fn(sid, ptr, n); }
      catch (err) {
        b.state.lastTrap = String((err && err.stack) || err);
        console.error("[orca-blood] trap in " + name + ": " + b.state.lastTrap);
        r = this.E_TRAP;
      }
      this.release(ptr, bytes);
      return r | 0;
    },
    // Call a Blood export with no payload.
    callSimple: function (name, sid) {
      var b = this.api();
      if (!b) return this.E_UNSUPPORTED;
      var e = b.exports();
      if (!e) return this.E_UNSUPPORTED;
      var fn = e[name];
      if (typeof fn !== "function") return this.E_UNSUPPORTED;
      try { return fn(sid) | 0; }
      catch (err) {
        b.state.lastTrap = String((err && err.stack) || err);
        console.error("[orca-blood] trap in " + name + ": " + b.state.lastTrap);
        return this.E_TRAP;
      }
    },
    writeText: function (outPtr, outCap, text) {
      var enc = new TextEncoder().encode(text);
      var cap = outCap >>> 0;
      var n = Math.min(enc.length, cap);
      if (outPtr && n > 0) HEAPU8.set(enc.subarray(0, n), outPtr >>> 0);
      return enc.length;
    },
    // Allocate a Blood output buffer, call a u32-returning export with NEED_SPACE retry,
    // and return { res, ptr, cap } (caller frees ptr with b.free(ptr, cap)).
    callOut: function (name, args, initialCap) {
      var b = this.api();
      if (!b) return { res: this.E_UNSUPPORTED, ptr: 0, cap: 0 };
      var e = b.exports();
      if (!e) return { res: this.E_UNSUPPORTED, ptr: 0, cap: 0 };
      var fn = e[name];
      if (typeof fn !== "function") return { res: this.E_UNSUPPORTED, ptr: 0, cap: 0 };
      var cap = Math.max(initialCap >>> 0, 4096);
      var ptr = b.alloc(cap, 16);
      if (!ptr) return { res: this.E_OOM, ptr: 0, cap: 0 };
      var res = 0;
      for (var attempt = 0; attempt < 4; attempt++) {
        try { res = fn.apply(null, args.concat([ptr, cap])) >>> 0; }
        catch (err) {
          b.state.lastTrap = String((err && err.stack) || err);
          console.error("[orca-blood] trap in " + name + ": " + b.state.lastTrap);
          b.free(ptr, cap);
          return { res: this.E_TRAP, ptr: 0, cap: 0 };
        }
        if (res !== this.NEED_SPACE_U32) break;
        var need = 0;
        if (name === "orca_session_step" || name === "orca_session_result") {
          need = b.call("orca_session_last_need", [args[0]]) >>> 0;
        } else if (name === "orca_support_preview" && typeof e.orca_support_preview_last_need === "function") {
          need = e.orca_support_preview_last_need() >>> 0;
        }
        if (need === 0) break; // OOM shares the 0xFFFFFFFE bit pattern; last_need == 0
        b.free(ptr, cap);
        cap = Math.max(need, cap * 2);
        ptr = b.alloc(cap, 16);
        if (!ptr) return { res: this.E_OOM, ptr: 0, cap: 0 };
      }
      return { res: res, ptr: ptr, cap: cap };
    }
  },

  _orca_blood_available: function () {
    var b = Module.__orcaBlood;
    return b && b.available() ? 1 : 0;
  },

  // Probe: instantiate Blood in this realm, call orca_abi_version / orca_probe_add /
  // orca_probe_checksum / orca_probe_report (scratch-buffer protocol with grow + retry) and check
  // whether the session ABI exists. Writes a text report into GUI memory at outPtr.
  // Returns 0 = probe ok, session ABI missing; 1 = probe ok, session ABI present;
  // -1 = probe mismatch; -10 = loader/wasm unavailable; -11 = trap.
  _orca_blood_probe_run__deps: ['$orcaBloodBridge'],
  _orca_blood_probe_run: function (outPtr, outCap) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) { B.writeText(outPtr, outCap, "blood-probe: loader not present"); return -10; }
    var e = b.exports();
    if (!e) { B.writeText(outPtr, outCap, "blood-probe: wasm not loaded (" + (b.state.error || "no bytes") + ")"); return -10; }
    var abi = b.call("orca_abi_version", []);
    var add = b.call("orca_probe_add", [19, 23]);
    var checksum = b.call("orca_probe_checksum", [10]) >>> 0;
    if (abi === B.E_TRAP || add === B.E_TRAP) {
      B.writeText(outPtr, outCap, "blood-probe: trap calling exports: " + (b.state.lastTrap || ""));
      return B.E_TRAP;
    }
    var cap = 4096, ptr = b.alloc(cap, 16), need = -1, report = "";
    for (var attempt = 0; attempt < 3 && ptr; attempt++) {
      need = b.call("orca_probe_report", [5, ptr, cap]);
      if (need < 0) break;
      if (need > cap) { b.free(ptr, cap); cap = need; ptr = b.alloc(cap, 16); continue; }
      report = new TextDecoder().decode(new Uint8Array(e.memory.buffer, ptr, need));
      break;
    }
    if (ptr) b.free(ptr, cap);
    var hasSession = typeof e.orca_session_create === "function";
    var sc = hasSession ? b.call("orca_session_create", [0, 0, 0, 0]) : B.E_UNSUPPORTED;
    var reportOk = report.indexOf("G28") >= 0;
    var ok = abi === 1 && add === 42 && reportOk;
    var text = "blood-probe[" + b.state.realm + "]: abi=" + abi + " add=" + add + " checksum=" + checksum +
      " report_bytes=" + need + " report_ok=" + reportOk +
      " has_session_create=" + hasSession + " session_create=" + sc +
      " wasm_bytes=" + b.state.bytes + " memory=" + e.memory.buffer.byteLength;
    B.writeText(outPtr, outCap, text);
    console.log("[orca-blood] " + text);
    if (!ok) return -1;
    return hasSession ? 1 : 0;
  },

  _orca_blood_abi_version__deps: ['$orcaBloodBridge'],
  _orca_blood_abi_version: function () {
    var b = orcaBloodBridge.api();
    if (!b) return -10;
    return b.call("orca_abi_version", []) | 0;
  },

  _orca_blood_abi_sizeof__deps: ['$orcaBloodBridge'],
  _orca_blood_abi_sizeof: function (kind) {
    var b = orcaBloodBridge.api();
    if (!b) return 0;
    return b.call("orca_abi_sizeof", [kind >>> 0]) >>> 0;
  },

  _orca_blood_session_create__deps: ['$orcaBloodBridge'],
  _orca_blood_session_create: function (configPtr, configLen, runtimePtr, runtimeLen) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e) return B.E_UNSUPPORTED;
    var cl = configLen >>> 0, rl = runtimeLen >>> 0;
    var cp = B.upload(configPtr, cl), rp = B.upload(runtimePtr, rl);
    if (!cp || (rl && !rp)) { B.release(cp, cl); B.release(rp, rl); return B.E_OOM; }
    var r = B.E_UNSUPPORTED;
    if (typeof e.orca_session_create === "function") {
      try { r = e.orca_session_create(cp, cl, rp, rl) | 0; }
      catch (err) {
        b.state.lastTrap = String((err && err.stack) || err);
        console.error("[orca-blood] trap in orca_session_create: " + b.state.lastTrap);
        r = B.E_TRAP;
      }
    }
    B.release(cp, cl); B.release(rp, rl);
    return r;
  },

  _orca_blood_session_set_runtime__deps: ['$orcaBloodBridge'],
  _orca_blood_session_set_runtime: function (sid, ptr, len) {
    return orcaBloodBridge.callWithPayload("orca_session_set_runtime", sid, ptr, len);
  },

  _orca_blood_begin_object__deps: ['$orcaBloodBridge'],
  _orca_blood_begin_object: function (sid, ptr, len) {
    return orcaBloodBridge.callWithPayload("orca_session_begin_object", sid, ptr, len);
  },

  _orca_blood_begin_volume__deps: ['$orcaBloodBridge'],
  _orca_blood_begin_volume: function (sid, ptr, len) {
    return orcaBloodBridge.callWithPayload("orca_session_begin_volume", sid, ptr, len);
  },

  _orca_blood_volume_vertices__deps: ['$orcaBloodBridge'],
  _orca_blood_volume_vertices: function (sid, ptr, floatCount) {
    return orcaBloodBridge.callWithArray("orca_session_volume_vertices", sid, ptr, floatCount);
  },

  _orca_blood_volume_indices__deps: ['$orcaBloodBridge'],
  _orca_blood_volume_indices: function (sid, ptr, indexCount) {
    return orcaBloodBridge.callWithArray("orca_session_volume_indices", sid, ptr, indexCount);
  },

  _orca_blood_volume_paint__deps: ['$orcaBloodBridge'],
  _orca_blood_volume_paint: function (sid, kind, ptr, len) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e) return B.E_UNSUPPORTED;
    var fn = e.orca_session_volume_paint;
    if (typeof fn !== "function") return B.E_UNSUPPORTED;
    var n = len >>> 0;
    var p = B.upload(ptr, n);
    if (!p) return B.E_OOM;
    var r;
    try { r = fn(sid, kind >>> 0, p, n) | 0; }
    catch (err) {
      b.state.lastTrap = String((err && err.stack) || err);
      console.error("[orca-blood] trap in orca_session_volume_paint: " + b.state.lastTrap);
      r = B.E_TRAP;
    }
    B.release(p, n);
    return r;
  },

  _orca_blood_end_volume__deps: ['$orcaBloodBridge'],
  _orca_blood_end_volume: function (sid) { return orcaBloodBridge.callSimple("orca_session_end_volume", sid); },

  _orca_blood_add_instance__deps: ['$orcaBloodBridge'],
  _orca_blood_add_instance: function (sid, ptr, len) {
    return orcaBloodBridge.callWithPayload("orca_session_add_instance", sid, ptr, len);
  },

  _orca_blood_end_object__deps: ['$orcaBloodBridge'],
  _orca_blood_end_object: function (sid) { return orcaBloodBridge.callSimple("orca_session_end_object", sid); },

  _orca_blood_prepare__deps: ['$orcaBloodBridge'],
  _orca_blood_prepare: function (sid) { return orcaBloodBridge.callSimple("orca_session_prepare", sid); },

  // One orca_session_step call: parses the TLV event stream and dispatches each record to the C++
  // export _orca_shim_on_event(type, payload_ptr, payload_len). Returns 0 when the phase is done,
  // 1 when more steps remain, or a negative ORCA_E_* code.
  _orca_blood_step__deps: ['$orcaBloodBridge'],
  _orca_blood_step: function (sid) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e) return B.E_UNSUPPORTED;
    if (typeof e.orca_session_step !== "function") return B.E_UNSUPPORTED;
    if (typeof Module._orca_shim_cancel_requested === "function" && Module._orca_shim_cancel_requested()) {
      if (typeof e.orca_session_cancel === "function") {
        try { e.orca_session_cancel(sid); } catch (err) { b.state.lastTrap = String((err && err.stack) || err); }
      }
    }
    var out = B.callOut("orca_session_step", [sid], 256 * 1024);
    if (out.res === B.E_TRAP || out.res === B.E_OOM || out.res === B.E_UNSUPPORTED) return out.res;
    if (out.res === B.NEED_SPACE_U32) {
      // last_need == 0 means OOM (the two share the 0xFFFFFFFE bit pattern).
      var need = b.call("orca_session_last_need", [sid]) >>> 0;
      if (out.ptr) b.free(out.ptr, out.cap);
      return need === 0 ? B.E_OOM : B.E_NEED_SPACE;
    }
    var res = out.res;
    if (res & 0x80000000) {
      // Negative error code cast to u32; still parse any EVT_ERROR record written before it.
      var errLen = 0;
      if (out.ptr) {
        var hdr = new Uint8Array(e.memory.buffer, out.ptr, 8);
        errLen = (hdr[4] | (hdr[5] << 8) | (hdr[6] << 16) | (hdr[7] << 24)) >>> 0;
        if (errLen > out.cap - 8) errLen = 0;
      }
      if (errLen > 0) {
        var eview = new Uint8Array(e.memory.buffer, out.ptr, 8 + errLen);
        var etype = eview[0] | (eview[1] << 8);
        var gptr0 = _malloc(errLen || 1) >>> 0;
        if (gptr0) {
          HEAPU8.set(eview.subarray(8, 8 + errLen), gptr0);
          if (typeof Module._orca_shim_on_event === "function") Module._orca_shim_on_event(etype, gptr0, errLen);
          _free(gptr0);
        }
      }
      if (out.ptr) b.free(out.ptr, out.cap);
      return res | 0;
    }
    var view = new Uint8Array(e.memory.buffer, out.ptr, res);
    var off = 0;
    while (off + 8 <= res) {
      var type = view[off] | (view[off + 1] << 8);
      var len = (view[off + 4] | (view[off + 5] << 8) | (view[off + 6] << 16) | (view[off + 7] << 24)) >>> 0;
      var p = off + 8;
      if (p + len > res) break;
      var gptr = _malloc(len || 1) >>> 0;
      if (gptr) {
        if (len) HEAPU8.set(view.subarray(p, p + len), gptr);
        if (typeof Module._orca_shim_on_event === "function") Module._orca_shim_on_event(type, gptr, len);
        _free(gptr);
      }
      off = p + len;
    }
    if (out.ptr) b.free(out.ptr, out.cap);
    return res === 0 ? 0 : 1;
  },

  // Copy the result blob into GUI memory at outPtr (up to outCap bytes); returns the total blob
  // size (may exceed outCap: caller retries with a larger buffer), or a negative ORCA_E_* code.
  _orca_blood_result__deps: ['$orcaBloodBridge'],
  _orca_blood_result: function (sid, outPtr, outCap) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e) return B.E_UNSUPPORTED;
    if (typeof e.orca_session_result !== "function") return B.E_UNSUPPORTED;
    var out = B.callOut("orca_session_result", [sid], Math.max(outCap >>> 0, 1024 * 1024));
    if (out.res === B.E_TRAP || out.res === B.E_OOM || out.res === B.E_UNSUPPORTED) return out.res;
    if (out.res === B.NEED_SPACE_U32) {
      var need = b.call("orca_session_last_need", [sid]) >>> 0;
      if (out.ptr) b.free(out.ptr, out.cap);
      return need === 0 ? B.E_OOM : B.E_NEED_SPACE;
    }
    var res = out.res;
    if (res & 0x80000000) {
      if (out.ptr) b.free(out.ptr, out.cap);
      return res | 0;
    }
    var n = Math.min(res, outCap >>> 0);
    if (outPtr && n) HEAPU8.set(new Uint8Array(e.memory.buffer, out.ptr, n), outPtr >>> 0);
    if (out.ptr) b.free(out.ptr, out.cap);
    return res | 0;
  },

  _orca_blood_export_begin__deps: ['$orcaBloodBridge'],
  _orca_blood_export_begin: function (sid, ptr, len) {
    return orcaBloodBridge.callWithPayload("orca_session_export_begin", sid, ptr, len);
  },

  _orca_blood_destroy__deps: ['$orcaBloodBridge'],
  _orca_blood_destroy: function (sid) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return;
    var e = b.exports();
    if (e && typeof e.orca_session_destroy === "function") {
      try { e.orca_session_destroy(sid); }
      catch (err) { b.state.lastTrap = String((err && err.stack) || err); }
    }
  },

  _orca_blood_cancel__deps: ['$orcaBloodBridge'],
  _orca_blood_cancel: function (sid) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return;
    var e = b.exports();
    if (e && typeof e.orca_session_cancel === "function") {
      try { e.orca_session_cancel(sid); }
      catch (err) { b.state.lastTrap = String((err && err.stack) || err); }
    }
  },

  // Low 32 bits of the packed progress word (matches the current `int orca_blood_progress(int)`
  // declaration in PrintBlood.cpp). Use _orca_blood_progress64 for the full u64.
  _orca_blood_progress__deps: ['$orcaBloodBridge'],
  _orca_blood_progress: function (sid) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e || typeof e.orca_session_progress !== "function") return B.E_UNSUPPORTED;
    try { return Number(BigInt.asUintN(64, e.orca_session_progress(sid)) & 0xFFFFFFFFn) | 0; }
    catch (err) { b.state.lastTrap = String((err && err.stack) || err); return B.E_TRAP; }
  },

  // Full packed u64 progress word as a BigInt (declare `uint64_t orca_blood_progress64(int)`).
  _orca_blood_progress64__deps: ['$orcaBloodBridge'],
  _orca_blood_progress64: function (sid) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return 0n;
    var e = b.exports();
    if (!e || typeof e.orca_session_progress !== "function") return 0n;
    try { return BigInt.asUintN(64, e.orca_session_progress(sid)); }
    catch (err) { b.state.lastTrap = String((err && err.stack) || err); return 0n; }
  },

  _orca_blood_last_need__deps: ['$orcaBloodBridge'],
  _orca_blood_last_need: function (sid) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return 0;
    return b.call("orca_session_last_need", [sid]) >>> 0;
  },

  _orca_blood_memory_stats__deps: ['$orcaBloodBridge'],
  _orca_blood_memory_stats: function (sid, outPtr, outLen) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e || typeof e.orca_session_memory_stats !== "function") return B.E_UNSUPPORTED;
    var words = outLen >>> 0;
    var cap = Math.max(words * 4, 32);
    var ptr = b.alloc(cap, 16);
    if (!ptr) return B.E_OOM;
    var r;
    try { r = e.orca_session_memory_stats(sid, ptr, words) >>> 0; }
    catch (err) {
      b.state.lastTrap = String((err && err.stack) || err);
      b.free(ptr, cap);
      return B.E_TRAP;
    }
    if (r === B.NEED_SPACE_U32) {
      var need = b.call("orca_session_last_need", [sid]) >>> 0;
      b.free(ptr, cap);
      return need === 0 ? B.E_OOM : B.E_NEED_SPACE;
    }
    if (!(r & 0x80000000)) {
      var n = Math.min(r, words * 4);
      if (outPtr && n) HEAPU8.set(new Uint8Array(e.memory.buffer, ptr, n), outPtr >>> 0);
    }
    b.free(ptr, cap);
    return r | 0;
  },

  // One-shot support preview: copies all payloads into Blood scratch, calls orca_support_preview,
  // copies the result blob into GUI memory at outPtr.
  _orca_blood_support_preview__deps: ['$orcaBloodBridge'],
  _orca_blood_support_preview: function (configPtr, configLen, runtimePtr, runtimeLen, descPtr, descLen,
                                          vertsPtr, floatCount, idxPtr, indexCount, paintPtr, paintLen, outPtr, outCap) {
    var B = orcaBloodBridge, b = B.api();
    if (!b) return B.E_UNSUPPORTED;
    var e = b.exports();
    if (!e) return B.E_UNSUPPORTED;
    if (typeof e.orca_support_preview !== "function") return B.E_UNSUPPORTED;
    var cl = configLen >>> 0, rl = runtimeLen >>> 0, dl = descLen >>> 0;
    var vc = floatCount >>> 0, ic = indexCount >>> 0, pl = paintLen >>> 0;
    var cp = B.upload(configPtr, cl), rp = B.upload(runtimePtr, rl), dp = B.upload(descPtr, dl);
    var vp = B.upload(vertsPtr, vc * 4), ip = B.upload(idxPtr, ic * 4), pp = B.upload(paintPtr, pl);
    var out = B.callOut("orca_support_preview", [cp, cl, rp, rl, dp, dl, vp, vc, ip, ic, pp, pl], Math.max(outCap >>> 0, 1024 * 1024));
    var r = out.res;
    if (r === B.NEED_SPACE_U32) {
      var need = 0;
      if (typeof e.orca_support_preview_last_need === "function") need = e.orca_support_preview_last_need() >>> 0;
      r = need === 0 ? B.E_OOM : B.E_NEED_SPACE;
    } else if (!(r & 0x80000000)) {
      var n = Math.min(r, outCap >>> 0);
      if (outPtr && n) HEAPU8.set(new Uint8Array(e.memory.buffer, out.ptr, n), outPtr >>> 0);
      r = r | 0;
    } else {
      r = r | 0;
    }
    if (out.ptr) b.free(out.ptr, out.cap);
    B.release(cp, cl); B.release(rp, rl); B.release(dp, dl);
    B.release(vp, vc * 4); B.release(ip, ic * 4); B.release(pp, pl);
    return r;
  }
});
