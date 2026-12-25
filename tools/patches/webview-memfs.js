// Single-file wxWebView fallback: load the program's own pages from MEMFS instead of
// the page origin + service worker. Inserted by tools/embed.mjs right after
// Module.wxwvUnresolve in the inlined orcaslicer.js (the same logic is in
// handoffs/BORC-17/page-bridge-web-single-file.patch for the build tree).
//
// The bridge script injected into every page's <head> (before the page's own scripts) tries the
// direct parent.wxwvBridge() first — the mt build's blob: URLs share the page's http origin, so
// the parent can reach into the frame. On file:// the page's origin is opaque ("null") and a
// blob: URL made from MEMFS is another opaque origin, so the direct access throws; the bridge then
// speaks postMessage over a MessageChannel (port2 handed to the parent in the 'hello' message,
// matched by event.source in page-bridge-web.js). The parent embeds the view's user agent, user
// scripts and handler names in window.__wxwvBoot so they are in place before the page's scripts.
Module.__wxwvBridge = `<style>:where(html){font-family:sans-serif}</style><script>(function(){
var W=window;
var boot=W.__wxwvBoot||{};delete W.__wxwvBoot;
var missingImg=null;
function missing(){if(!missingImg)missingImg=URL.createObjectURL(new Blob([],{type:'image/png'}));return missingImg;}
try{if(parent&&parent.wxwvBridge&&W.frameElement&&W.frameElement.dataset&&W.frameElement.dataset.wxwv!==undefined){
  parent.wxwvBridge(W,W.frameElement);
  var pv=parent.Module&&parent.Module.wxwvViews?parent.Module.wxwvViews.get(+W.frameElement.dataset.wxwv):null;
  if(pv&&parent.Module.__wxwvMapUrl){
    var dfix=function(el){
      if(!el||el.nodeType!==1)return;
      var tag=el.tagName,attr=(tag==='LINK')?'href':((tag==='IMG'||tag==='SCRIPT'||tag==='IFRAME'||tag==='SOURCE'||tag==='VIDEO'||tag==='AUDIO'||tag==='EMBED')?'src':null);
      if(!attr)return;
      var v=el.getAttribute(attr);
      if(!v||/^(blob:|data:|about:|javascript:|mailto:|tel:|#)/i.test(v))return;
      var abs;try{abs=new URL(v,document.baseURI).href;}catch(e){return;}
      if(!/^file:/i.test(abs))return;
      var m=parent.Module.__wxwvMapUrl(abs,pv);
      if(m)el.setAttribute(attr,m);
      else if(tag==='IMG')el.setAttribute(attr,missing());
    };
    var dscan=function(root){
      if(!root)return;
      if(root.nodeType===1)dfix(root);
      if(!root.querySelectorAll)return;
      var list=root.querySelectorAll('img[src],script[src],iframe[src],link[href],source[src],video[src],audio[src],embed[src]');
      for(var i=0;i<list.length;i++)dfix(list[i]);
    };
    try{new MutationObserver(function(muts){
      for(var i=0;i<muts.length;i++){
        var mu=muts[i];
        if(mu.type==='attributes')dfix(mu.target);
        else for(var j=0;j<mu.addedNodes.length;j++)dscan(mu.addedNodes[j]);
      }
    }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src','href']});}catch(e){}
  }
  return;
}}catch(e){}
var ppost=null;try{ppost=parent.postMessage.bind(parent);}catch(e){}
if(!ppost)return;
var ch=new MessageChannel(),port=ch.port1;
var runner=new MessageChannel();
runner.port1.onmessage=function(e){try{(0,eval)(e.data);}catch(x){console.error(x);}};
var installed={};
function install(names){
  var keep={};
  (names||[]).forEach(function(n){
    keep[n]=true;
    if(installed[n])return;
    var h={postMessage:function(m){port.postMessage({__wxwv:1,kind:'msg',name:n,data:m});}};
    W[n]=h;
    W.webkit=W.webkit||{};W.webkit.messageHandlers=W.webkit.messageHandlers||{};
    W.webkit.messageHandlers[n]=h;
    installed[n]=true;
  });
  Object.keys(installed).forEach(function(n){
    if(keep[n])return;
    try{if(W[n]&&W[n].postMessage)delete W[n];}catch(e){}
    try{if(W.webkit&&W.webkit.messageHandlers)delete W.webkit.messageHandlers[n];}catch(e){}
    delete installed[n];
  });
}
function setUA(ua){if(!ua)return;try{Object.defineProperty(W.navigator,'userAgent',{get:function(){return ua;},configurable:true});}catch(e){}}
function run(js){try{(0,eval)(js);}catch(x){console.error(x);}}
var mapSeq=0,mapCbs={};
function mapUrl(u,cb){var id=++mapSeq;mapCbs[id]=cb;port.postMessage({__wxwv:1,kind:'map',id:id,url:u});}
function resolve(u){try{return new URL(String(u),document.baseURI).href;}catch(e){return String(u);}}
function isFile(u){return /^file:/i.test(u);}
function isSkip(u){return /^(blob:|data:|about:|javascript:|mailto:|tel:|#)/i.test(u);}
function fixEl(el){
  if(!el||el.nodeType!==1)return;
  var tag=el.tagName,attr=(tag==='LINK')?'href':((tag==='IMG'||tag==='SCRIPT'||tag==='IFRAME'||tag==='SOURCE'||tag==='VIDEO'||tag==='AUDIO'||tag==='EMBED')?'src':null);
  if(!attr)return;
  var v=el.getAttribute(attr);
  if(!v||isSkip(v))return;
  var abs=resolve(v);
  if(!isFile(abs)||el.__wxwvMap===abs)return;
  el.__wxwvMap=abs;
  mapUrl(abs,function(m){if(m){el.__wxwvMap=m;el.setAttribute(attr,m);}else if(tag==='IMG'){el.__wxwvMap='missing';el.setAttribute(attr,missing());}});
}
function scan(root){
  if(!root)return;
  if(root.nodeType===1)fixEl(root);
  if(!root.querySelectorAll)return;
  var list=root.querySelectorAll('img[src],script[src],iframe[src],link[href],source[src],video[src],audio[src],embed[src]');
  for(var i=0;i<list.length;i++)fixEl(list[i]);
}
port.onmessage=function(e){
  var d=e.data||{};
  if(!d||d.__wxwv!==1)return;
  if(d.kind==='eval'){
    var out;try{out={ok:true,value:(0,eval)(d.js)};}catch(x){console.error(x);out={ok:false};}
    if(d.id)port.postMessage({__wxwv:1,kind:'evalResult',id:d.id,ok:out.ok,value:out.ok?out.value:undefined});
  }else if(d.kind==='run'){runner.port2.postMessage(d.js);}
  else if(d.kind==='script'){run(d.js);}
  else if(d.kind==='handlers'){install(d.names);}
  else if(d.kind==='ua'){setUA(d.ua);}
  else if(d.kind==='mapResult'){var cb=mapCbs[d.id];delete mapCbs[d.id];if(cb)cb(d.url||null);}
  else if(d.kind==='reload'){try{location.reload();}catch(x){}}
};
install(boot.handlers||['wx']);
if(boot.ua)setUA(boot.ua);
(boot.scripts||[]).forEach(run);
var focused=function(){port.postMessage({__wxwv:1,kind:'focus'});};
W.addEventListener('focus',focused);
W.addEventListener('pointerdown',focused,true);
['keydown','keyup'].forEach(function(type){
  W.addEventListener(type,function(e){
    if(e.defaultPrevented||e.isComposing)return;
    var t=e.target;
    var edit=t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName||''));
    if(edit?e.key!=='Escape':/^(Tab|Arrow|Page|Home$|End$| $)/.test(e.key))return;
    port.postMessage({__wxwv:1,kind:'key',type:type,key:e.key,code:e.code,keyCode:e.keyCode,which:e.which,charCode:e.charCode,location:e.location,repeat:e.repeat,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey,metaKey:e.metaKey});
  });
});
W.__wxwvNavigate=function(u){port.postMessage({__wxwv:1,kind:'navigate',url:resolve(u)});};
W.__wxwvOpen=function(u,t){port.postMessage({__wxwv:1,kind:'open',url:resolve(u),target:t||''});};
W.__wxwvMapAsync=function(u,cb){var abs=resolve(u);if(!isFile(abs)){cb(null);return;}mapUrl(abs,cb);};
W.__wxwvCross=true;
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;
  if(!a)return;
  var href=a.getAttribute('href');
  if(!href||/^(#|javascript:|mailto:|tel:)/i.test(href))return;
  var abs=resolve(href);
  if(isFile(abs)){e.preventDefault();W.__wxwvNavigate(abs);}
  else if(/^https?:/i.test(abs)){e.preventDefault();W.__wxwvOpen(abs,a.target||'');}
},true);
if(W.navigation&&W.navigation.addEventListener){
  W.navigation.addEventListener('navigate',function(e){
    if(!e.cancelable||!e.destination)return;
    var u=e.destination.url;
    if(/^https?:/i.test(u)){e.preventDefault();W.__wxwvOpen(u,'_blank');}
  });
}
try{new MutationObserver(function(muts){
  for(var i=0;i<muts.length;i++){
    var m=muts[i];
    if(m.type==='attributes')fixEl(m.target);
    else for(var j=0;j<m.addedNodes.length;j++)scan(m.addedNodes[j]);
  }
}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src','href']});}catch(e){}
try{ppost({__wxwv:1,kind:'hello',href:location.href,title:document.title,ua:navigator.userAgent,scripts:(boot.scripts||[]).length},'*',[ch.port2]);}catch(e){console.error('wxwv hello: '+e);}
W.addEventListener('load',function(){port.postMessage({__wxwv:1,kind:'loaded',href:location.href,title:document.title});});
})();<\/script>`;
Module.__wxwvBootFor=function(view){
  var boot={handlers:view?Array.from(view.handlers):['wx'],ua:view?view.userAgent:'',scripts:view?view.scripts.slice():[]};
  var json=JSON.stringify(boot).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  return '<script>window.__wxwvBoot='+json+';<\/script>';
};
Module.__wxwvBridgeFor=function(view){return Module.__wxwvBridge+Module.__wxwvBootFor(view);};
Module.__wxwvBlobMap=new Map();
Module.__wxwvBlobCache=new Map();
Module.__wxwvMime=function(p){var e=(p.match(/\.([a-z0-9]+)$/i)||[])[1]||"";e=e.toLowerCase();return({html:"text/html",htm:"text/html",css:"text/css",js:"text/javascript",mjs:"text/javascript",json:"application/json",svg:"image/svg+xml",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp",ico:"image/x-icon",woff:"font/woff",woff2:"font/woff2",ttf:"font/ttf",otf:"font/otf",wasm:"application/wasm",txt:"text/plain",xml:"application/xml",pdf:"application/pdf",mp4:"video/mp4",webm:"video/webm",mp3:"audio/mpeg",wav:"audio/wav"})[e]||"application/octet-stream"};
Module.__wxwvExists=function(p){try{return FS.analyzePath(p).exists}catch(e){return false}};
Module.__wxwvAbs=function(ref,base){try{var u=new URL(ref,base);if(u.protocol!=="file:"&&u.origin!==location.origin)return null;var p=decodeURIComponent(u.pathname);return Module.__wxwvExists(p)?p:null}catch(e){return null}};
Module.__wxwvBridgeHtml=function(html,view){return Module.__wxwvBridgeFor(view)+html};
Module.__wxwvRewriteCss=function(css,path){var base=location.origin+path;return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g,function(m,q,ref){if(/^(data:|https?:|blob:|about:|#|\/\/)/i.test(ref))return m;var abs=Module.__wxwvAbs(ref,base);if(!abs)return m;var u=Module.__wxwvBlob(abs,Module.__wxwvMime(abs),"");return u?"url("+q+u+q+")":m}).replace(/@import\s+(['"])([^'"]+)\1/g,function(m,q,ref){if(/^(data:|https?:|blob:)/i.test(ref))return m;var abs=Module.__wxwvAbs(ref,base);if(!abs)return m;var u=Module.__wxwvBlob(abs,"text/css","");return u?"@import "+q+u+q:m})};
Module.__wxwvRewriteJs=function(js,path){return js.replace(/\b(?:(?:window|document)\.)?location\.href\s*=(?!=)\s*([^;\n]+);/g,function(m,rhs){return "__wxwvGo("+rhs+");"}).replace(/\bdocument\.location\.href\b/g,"__wxwvHref").replace(/\b(?:(?:window|document)\.)?location\.search\b/g,"__wxwvSearch")};
Module.__wxwvShim=function(path,search){var dir=(location.origin+path).replace(/[^/]*$/,"");return '<base href="'+dir.replace(/"/g,"&quot;")+'"><script>(function(){window.__wxwvSearch='+JSON.stringify(search||"")+';window.__wxwvHref='+JSON.stringify("file://"+path+(search||""))+';function map(u){try{if(!u)return null;var a=new URL(String(u),document.baseURI).href;if(parent&&parent.Module&&parent.Module.__wxwvMapUrl)return parent.Module.__wxwvMapUrl(a);}catch(e){}return null;}function abs(u){try{return new URL(String(u),document.baseURI).href;}catch(e){return String(u);}}function nav(u){try{if(parent&&parent.Module&&parent.Module.__wxwvNavigate&&window.frameElement){parent.Module.__wxwvNavigate(window.frameElement,abs(u));return true;}}catch(e){}return false;}window.__wxwvGo=function(u){if(nav(u))return;if(window.__wxwvNavigate){window.__wxwvNavigate(u);return;}var m=map(u);location.href=m||abs(u);};var oo=window.open;window.open=function(u,t,f){if(u){if(!t||t==="_self"){if(nav(u))return null;}if(window.__wxwvCross){if(!t||t==="_self"){window.__wxwvNavigate(u);return null;}window.__wxwvOpen(u,t);return null;}var m=map(u);if(m){if(!t||t==="_self"){location.href=m;return null;}return oo.call(window,m,t,f);}}return oo.apply(window,arguments);};var of=window.fetch;if(of)window.fetch=function(i,o){if(window.__wxwvMapAsync&&typeof i==="string"){var a=abs(i);if(/^file:/i.test(a)){return new Promise(function(res,rej){window.__wxwvMapAsync(a,function(m){of.call(window,m||i,o).then(res,rej);});});}}try{if(typeof i==="string"){var m=map(i);if(m)i=m;}}catch(e){}return of.call(window,i,o);};var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var a=Array.prototype.slice.call(arguments);try{var mm=map(u);if(mm)a[1]=mm;}catch(e){}return xo.apply(this,a);};function pp(C,p,noAsync){try{var d=Object.getOwnPropertyDescriptor(C.prototype,p);if(!d||!d.set)return;Object.defineProperty(C.prototype,p,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){var m=map(v);if(m)return d.set.call(this,m);if(!noAsync&&window.__wxwvMapAsync&&typeof v==="string"&&!/^(blob:|data:|about:|javascript:|#)/i.test(v)){var a=abs(v);if(/^file:/i.test(a)){var self=this;window.__wxwvMapAsync(a,function(mm){d.set.call(self,mm||v);});return;}}return d.set.call(this,v);}});}catch(e){}}pp(HTMLImageElement,"src");pp(HTMLScriptElement,"src");pp(HTMLIFrameElement,"src");pp(HTMLLinkElement,"href");pp(HTMLSourceElement,"src");pp(HTMLMediaElement,"src");pp(HTMLAnchorElement,"href",1);})();<\/script>';};
Module.__wxwvRewriteHtml=function(html,path,search,view){var dir=path.replace(/[^/]*$/,"");var base=location.origin+dir;function res(ref){if(!ref)return null;ref=ref.trim();if(/^(data:|https?:|blob:|about:|#|javascript:|mailto:|tel:|\/\/)/i.test(ref))return null;var abs=Module.__wxwvAbs(ref,base);if(!abs)return null;return Module.__wxwvBlob(abs,Module.__wxwvMime(abs),"");}function attrs(chunk){chunk=chunk.replace(/\b(src|href|poster|data-src)\s*=\s*(["'])([^"']*)\2/gi,function(m,attr,q,val){var u=res(val);return u?attr+"="+q+u+q:m});chunk=chunk.replace(/\bsrcset\s*=\s*(["'])([^"']*)\1/gi,function(m,q,val){if(val.indexOf("data:")>=0)return m;var parts=val.split(",").map(function(s){var t=s.trim().split(/\s+/);var u=res(t[0]);if(u)t[0]=u;return t.join(" ")});return "srcset="+q+parts.join(",")+q});chunk=chunk.replace(/\bstyle\s*=\s*(["'])([^"']*)\1/gi,function(m,q,css){return "style="+q+Module.__wxwvRewriteCss(css,path)+q});return chunk;}var out="",last=0,re=/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi,m;while((m=re.exec(html))){out+=attrs(html.slice(last,m.index));var block=m[0];if(/^<style/i.test(block))block=block.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/i,function(_,a,css,b){return a+Module.__wxwvRewriteCss(css,path)+b});else block=block.replace(/^<script\b[^>]*>/i,function(tag){return attrs(tag)});out+=block;last=m.index+m[0].length;}out+=attrs(html.slice(last));var head=Module.__wxwvBridgeFor(view)+Module.__wxwvShim(path,search);if(/<head\b[^>]*>/i.test(out))out=out.replace(/<head\b[^>]*>/i,function(t){return t+head});else out=head+out;return out;};
Module.__wxwvBlob=function(path,mime,search,view){var key=mime+"|"+path+(mime==="text/html"?"|"+(search||"")+"|"+(view?(view.id+":"+view.scripts.length+":"+view.handlers.size+":"+(view.userAgent||"").length):"0"):"");var hit=Module.__wxwvBlobCache.get(key);if(hit)return hit;var data;try{data=FS.readFile(path)}catch(e){return null}if(mime==="text/css")data=Module.__wxwvRewriteCss(new TextDecoder().decode(data),path);else if(mime==="text/javascript")data=Module.__wxwvRewriteJs(new TextDecoder().decode(data),path);else if(mime==="text/html")data=Module.__wxwvRewriteHtml(new TextDecoder().decode(data),path,search||"",view);var url=URL.createObjectURL(new Blob([data],{type:mime}));Module.__wxwvBlobCache.set(key,url);return url;};
Module.__wxwvMapUrl=function(abs,view){try{var u=new URL(abs);if(u.protocol!=="file:"&&u.origin!==location.origin)return null;var p=decodeURIComponent(u.pathname);if(!Module.__wxwvExists(p))return null;return Module.__wxwvBlob(p,Module.__wxwvMime(p),u.search,view)}catch(e){return null}};
Module.__wxwvLocal=function(href,view){try{var u=new URL(href);if(u.protocol!=="file:"&&u.origin!==location.origin)return null;var p=decodeURIComponent(u.pathname);if(!Module.__wxwvExists(p))return null;var url=Module.__wxwvBlob(p,Module.__wxwvMime(p),u.search,view);if(!url)return null;Module.__wxwvBlobMap.set(url,"file://"+p+u.search+u.hash);return url}catch(e){return null}};
// file:// (opaque origin): a blob: URL made from MEMFS is another opaque origin, so the frame could not reach
// the parent (the bridge) and could not load the parent's blob: subresources (scripts, CSS, images: "Not allowed
// to load local resource"). A srcdoc frame inherits the page's opaque origin instead: same-origin with the parent,
// so the direct bridge and the parent's blob: subresources work. Returns the rewritten HTML, or null when not on
// an opaque origin (the mt build keeps blob: URLs) or the path is not an HTML file in MEMFS.
Module.__wxwvSrcdoc=function(href,view){try{if(location.protocol!=="file:")return null;var u=new URL(href);if(u.protocol!=="file:")return null;var p=decodeURIComponent(u.pathname);if(!Module.__wxwvExists(p)||Module.__wxwvMime(p)!=="text/html")return null;var html=new TextDecoder().decode(FS.readFile(p));return Module.__wxwvRewriteHtml(html,p,u.search||"",view)}catch(e){return null}};
// Navigation from a page in the frame (window.open(..., '_self'), location.href = ...): the shim calls this with
// its frameElement (same-origin srcdoc frame). Another site opens in a new tab; a MEMFS page replaces the frame's
// srcdoc (or, off file://, its blob URL).
Module.__wxwvNavigate=function(frame,url){try{var v=Module.wxwvViews.get(+frame.dataset.wxwv);if(!v)return;var href=Module.wxwvResolve(url);if(Module.wxwvOutside(href)){Module.wxwvOpenTab(href);return;}var html=Module.__wxwvSrcdoc(href,v);if(html!==null){v.url=href;v.port=null;v.ready=false;v.queue=[];v.frame.srcdoc=html;return;}var m=Module.__wxwvMapUrl?Module.__wxwvMapUrl(href,v):null;v.url=href;v.port=null;v.ready=false;v.queue=[];v.frame.src=m||href}catch(e){console.error('wxWebView navigate: '+e)}};
