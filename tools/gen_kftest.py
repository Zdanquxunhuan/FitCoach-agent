"""用小程序里同一份 drawFigure 生成验证页，避免两边代码走样。"""
import json

JS = r"F:\myproject\FitCoach-agent\miniapp\pages\compare\compare.js"
KF = r"F:\myproject\FitCoach-agent\.spike\cmp3.json"
OUT = r"F:\myproject\FitCoach-agent\.artideck\artifacts\artboard\fitcoach-sage\pages\kftest.html"

js = open(JS, encoding="utf-8").read()
start = js.index("/** 把 33 个归一化关键点画成一个实心小人")
end = js.index("Page({", start)
fn = js[start:end].strip()
assert "padTop" in fn, "抽取到的函数不是最新版本"

d = json.load(open(KF, encoding="utf-8"))
kf = {"before": d["keyframes"]["before"]["peak"], "after": d["keyframes"]["after"]["peak"]}

TEMPLATE = """<!doctype html>
<html><head><meta charset="utf-8"><title>假人验证</title>
<style>
body{background:#eff3f2;margin:0;display:flex;gap:16px;padding:16px}
.frame{width:170px;height:220px;border-radius:14px;background:#eff3f2}
.frame.b{background:#e3f7ed}
canvas{width:100%;height:100%;display:block}
</style></head>
<body>
<div class="frame"><canvas id="a"></canvas></div>
<div class="frame b"><canvas id="b"></canvas></div>
<script>
const KF = __KF__;
__FN__
const A={body:"#d8ece6",edge:"#8fb8b0",head:"#e6d2c2"};
const B={body:"#bfe8db",edge:"#0a7268",head:"#e0b894"};
[["a",KF.before,A],["b",KF.after,B]].forEach(function(pair){
  var id=pair[0], pts=pair[1], pal=pair[2];
  var c=document.getElementById(id);
  var r=c.getBoundingClientRect();
  var dpr=Math.min(devicePixelRatio||1,2);
  c.width=Math.round(r.width*dpr); c.height=Math.round(r.height*dpr);
  var ctx=c.getContext("2d"); ctx.scale(dpr,dpr);
  drawFigure(ctx,r.width,r.height,pts,pal);
});
window.MEASURE=function(){
  var out={};
  ["a","b"].forEach(function(id){
    var c=document.getElementById(id), ctx=c.getContext("2d");
    var d=ctx.getImageData(0,0,c.width,c.height).data;
    var n=0,minX=1e9,maxX=-1,minY=1e9,maxY=-1,head=0,hMinY=1e9,hMaxY=-1;
    for(var y=0;y<c.height;y++)for(var x=0;x<c.width;x++){
      var i=(y*c.width+x)*4,r=d[i],g=d[i+1],b=d[i+2],a=d[i+3];
      if(a<10)continue;
      n++; if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y;
      if(r>190&&g>160&&r-b>18&&b>120){head++; if(y<hMinY)hMinY=y; if(y>hMaxY)hMaxY=y;}
    }
    out[id]={coverage:+(n/(c.width*c.height)).toFixed(3),bbox:[minX,minY,maxX,maxY],
      touchesTop:minY<=2,touchesBottom:maxY>=c.height-3,headH:(hMaxY-hMinY),canvas:[c.width,c.height]};
  });
  return out;
};
</script></body></html>
"""

html = TEMPLATE.replace("__KF__", json.dumps(kf)).replace("__FN__", fn)
open(OUT, "w", encoding="utf-8").write(html)
print("chars:", len(html), "| fn chars:", len(fn), "| padTop:", "padTop" in html)
