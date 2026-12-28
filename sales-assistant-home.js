"use strict";
function isPilotHome(host,path) {
  const hostname=String(host||"").trim().toLowerCase().replace(/:\d+$/,"");
  return ["bossmobility.net","www.bossmobility.net"].includes(hostname)
    && ["/","/index","/index.html"].includes(path);
}
module.exports={isPilotHome};
