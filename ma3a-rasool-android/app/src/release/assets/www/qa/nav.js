(() => {
  const $ = id => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const nav = [...document.querySelectorAll(".bottom-nav [data-nav]")];
  const running = new WeakMap();
  function move(el,frames,options) {
    if (!el || reduce.matches || !window.Motion?.animate) return;
    running.get(el)?.stop();
    running.set(el, Motion.animate(el,frames,options));
  }
  function enter(el,direction) {
    if (el.id==="screen-quran") return;
    move(el,{opacity:[0.55,1],transform:["translateX("+direction*22+"px)","none"]},
      {duration:0.29,ease:[.2,.82,.28,1]});
  }

  const indicator=document.createElement("span");
  indicator.className="active-line";
  indicator.setAttribute("aria-hidden","true");
  nav[0].parentElement.append(indicator);
  let index=0;
  function line(i){return "translateX("+((4-i)*100)+"%)";}
  function screenChanged(){
    const screen=document.querySelector(".screen.active");
    const next=nav.findIndex(b=>b.classList.contains("active"));
    if(!screen || next<0) return;
    if (reduce.matches || !window.Motion?.animate) indicator.style.transform=line(next);
    else {
      move(indicator,{transform:[getComputedStyle(indicator).transform==="none"?line(index):getComputedStyle(indicator).transform,line(next)]},
        {type:"spring",bounce:.09,duration:.42});
      move(nav[next].querySelector(".nav-icon"), {transform:["translateY(3px) scale(.88)","translateY(-3px) scale(1.06)","translateY(-1px) scale(1)"]},
        {duration:.36,ease:"easeOut"});
      enter(screen,next>index?-1:1);
    }
    index=next;
  }
  const observer=new MutationObserver(screenChanged);
  document.querySelectorAll(".screen").forEach(el=>observer.observe(el,{attributes:true,attributeFilter:["class"]}));

  function pane(id,animate=true) {
    const panel=$(id);
    const buttons=[...panel.closest(".screen").querySelectorAll("[data-pane]")];
    const last=buttons.findIndex(b=>b.getAttribute("aria-pressed")==="true");
    buttons.forEach(b=>{
      const active=b.dataset.pane===id;
      b.setAttribute("aria-pressed",String(active));
      $(b.dataset.pane).hidden=!active;
    });
    if(animate) enter(panel,buttons.findIndex(b=>b.dataset.pane===id)>last?-1:1);
  }
  pane("chapters",false);
  pane("library-book",false);
  document.addEventListener("click",event=>{
    const tab=event.target.closest("[data-pane]");
    if(tab && tab.getAttribute("aria-pressed")!=="true") pane(tab.dataset.pane);
    const link=event.target.closest('[data-navigate="wird"]');
    if(link) pane(link.dataset.initialPane || "chapters",false);
  });
})();

