/** Yandex Metrika counter of ymy.ru. */
export const METRIKA_ID = 115272788;

/**
 * Pages Metrika never sees, neither views nor Webvisor recordings:
 * addresses holding a one-time secret (password reset, e-mail confirmation, invitation, company claim)
 * and signed-in areas with customers' data (account, admin, CRM, deals, messages).
 */
export const PRIVATE_PATH = /^\/[^/]+\/(reset|verify|invite|producers\/confirm|account|admin|crm|deals|messages)(\/|$)/;

/** Counter code for <head>. Runs only on ymy.ru, so demo and local copies stay out of the statistics. */
export const METRIKA_SCRIPT = `(function(){
if(!/(^|\\.)ymy\\.ru$/.test(location.hostname))return;
window.ymyMetrika=1;
var hidden=${PRIVATE_PATH};
if(hidden.test(location.pathname))return;
(function(m,e,t,r,i,k,a){
m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
m[i].l=1*new Date();
for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}
k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=${METRIKA_ID}','ym');
var from=document.referrer;
try{if(hidden.test(new URL(from).pathname))from=location.origin+'/';}catch(e){}
ym(${METRIKA_ID},'init',{ssr:true,webvisor:true,clickmap:true,ecommerce:'dataLayer',referrer:from,url:location.href,accurateTrackBounce:true,trackLinks:true});
})();`;
