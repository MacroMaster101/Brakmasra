export const SPLASH_KEY = "brakmasra_splash";

/* Runs in the page head, so the splash is already up at the first paint and never needs React.
   Home opened or refreshed at the top always plays it (a little shorter after the first time).
   Other pages play it only as the first page of a visit; after that their outlines do the job.
   It leaves when the page has arrived (or after four seconds), and stays away from checkout,
   sign-in and staff pages, from links to a section of a page, from a refresh part-way down, from Back and Forward, and from
   visitors who prefer less motion. The scroll key matches scrollStorageKey(). */
export const splashScript = `try{(function(){var root=document.documentElement,start=Date.now(),left=false,path=location.pathname,seen=sessionStorage.getItem('${SPLASH_KEY}'),nav=(performance.getEntriesByType('navigation')[0]||{}).type;if((seen&&path!=='/')||nav==='back_forward'||location.hash.length>1||/^\\/(admin|account|auth|login|signup|forgot-password|reset-password|checkout)(\\/|$)/.test(path)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;if(nav==='reload'&&+sessionStorage.getItem('brakmasra_scroll_'+path+location.search)>40)return;sessionStorage.setItem('${SPLASH_KEY}','1');root.dataset.splash='in';function leave(){if(left)return;left=true;root.dataset.splash='out';setTimeout(function(){delete root.dataset.splash},1000)}document.addEventListener('DOMContentLoaded',function(){setTimeout(leave,Math.max(0,(seen?1500:1900)-(Date.now()-start)))});setTimeout(leave,4000);addEventListener('pointerdown',leave,{once:true});addEventListener('keydown',leave,{once:true})})()}catch(e){}`;
