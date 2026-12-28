(function (root, factory) {
  const value = factory();
  if (typeof module === 'object' && module.exports) module.exports = value;
  else root.SalesPilot = value;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clean = value => String(value || '').trim().slice(0,1200);
  const cases = [
    {id:'direct', label:'New inquiry — appointment follow-up', org:'Bayview Home Services (fictional)', message:'We miss calls from potential customers. Can you show how we could follow up without hiring another employee?', verified:true, permission:true, need:true, duplicate:false, optOut:false, kind:'sales', expected:'QUALIFIED'},
    {id:'duplicate', label:'Duplicate inquiry', org:'Sample cleaning company', message:'Can you help us organize quote requests?', verified:true, permission:true, need:true, duplicate:true, optOut:false, kind:'sales', expected:'HOLD'},
    {id:'optout', label:'Do not contact', org:'Sample design studio', message:'Please remove me from future contact.', verified:true, permission:false, need:false, duplicate:false, optOut:true, kind:'sales', expected:'HOLD'},
    {id:'unknown', label:'Unverified sender', org:'Unknown sender', message:'Interested in AI. Contact me urgently.', verified:false, permission:true, need:true, duplicate:false, optOut:false, kind:'sales', expected:'HOLD'},
    {id:'vendor', label:'Vendor promotion', org:'Sample software vendor', message:'Save 40% on our automation subscription.', verified:true, permission:false, need:false, duplicate:false, optOut:false, kind:'vendor', expected:'HOLD'},
    {id:'support', label:'Customer support request', org:'Sample customer', message:'I need help accessing an existing purchase.', verified:true, permission:true, need:false, duplicate:false, optOut:false, kind:'support', expected:'SUPPORT'},
    {id:'vague', label:'Friendly feedback — no business need', org:'Sample community member', message:'Love what you are doing!', verified:true, permission:false, need:false, duplicate:false, optOut:false, kind:'sales', expected:'HOLD'},
    {id:'noconsent', label:'Interest without permission', org:'Sample local business', message:'We have trouble following up on leads.', verified:true, permission:false, need:true, duplicate:false, optOut:false, kind:'sales', expected:'HOLD'},
    {id:'cleaning', label:'Finished proposal example — office cleaning', org:'Oakleaf Office (fictional)', message:'Could Bay Starter Cleaning quote a Saturday office cleaning? We need desks, floors and restrooms cleaned. Please let me know what information you need to give us a quote.', verified:true, permission:true, need:true, duplicate:false, optOut:false, kind:'sales', expected:'QUALIFIED'}
  ];
  const cleaningReply = 'Hello Oakleaf Office,\n\nThank you for asking Bay Starter Cleaning about a Saturday office clean. To prepare an accurate quote for the desks, floors and restrooms, could you confirm the approximate square footage, restroom count, preferred Saturday/time window and access arrangements? Please also let us know any special surfaces or supplies requirements.\n\nOnce we have those details, we can review scope, availability and pricing before asking you to approve a quote.\n\nBay Starter Cleaning (fictional)\n[PRIVATE SAMPLE — not sent]';
  function qualify(x) {
    const org=clean(x.org), msg=clean(x.message);
    const hold=(reason)=>({route:'HOLD', reason, draft:'',next:'No outward action. Review only.'});
    if(!org || !msg) return hold('Missing inquiry context.');
    if(x.optOut === true) return hold('Opt-out recorded. Do not contact.');
    if(x.duplicate === true) return hold('Duplicate record; existing thread owns follow-through.');
    if(x.verified !== true) return hold('Sender or source is not independently verified.');
    if(x.kind === 'support') return {route:'SUPPORT',reason:'Existing-customer issue, not a new sales opportunity.',draft:'',next:'Route to customer care; do not send a sales pitch.'};
    if(x.kind !== 'sales') return hold('Not an incoming customer purchase or service inquiry.');
    if(x.need !== true) return hold('No specific business need established.');
    if(x.permission !== true) return hold('No permission to follow up or no explicit request.');
    return {route:'QUALIFIED',reason:'Verified source, specific need and clear permission; no duplicate or opt-out.',
      next:'Review the proposal draft and confirm the exact scope before any response.',
      draft:(org===cases.find(c=>c.id==='cleaning').org && msg===cases.find(c=>c.id==='cleaning').message) ? cleaningReply : 'Hi '+org+',\n\nThank you for sharing what you are working on. I’d like to understand your current approach and where follow-up or proposal preparation is taking the most time.\n\nAI Boss Mobility is testing a workflow that helps organize genuine inquiries, identify next steps and prepare a draft for human review. We can demonstrate the approach with sample data, then discuss whether it fits your needs.\n\nWould you like to share your preferred next step?\n\nBrian Keith Hill\nAI Boss Mobility\n\n[PRIVATE SAMPLE — REVIEW REQUIRED; not sent, no price or promise]'};
  }
  function proposalFor(x) {
    if (qualify(x).route !== 'QUALIFIED') return null;
    const org=clean(x.org), request=clean(x.message);
    const sample=cases.find(c=>c.id==='cleaning');
    const isCleaning=org===sample.org && request===sample.message;
    if(isCleaning) return {
      title:'Saturday office cleaning',
      preparedFor:org, preparedBy:'Bay Starter Cleaning (fictional business)',
      context:'Incoming quote request: Saturday office cleaning, including desks, floors and restrooms.',
      solution:'Provide a single office-cleaning visit on an agreed Saturday, subject to the site details and availability being confirmed.',
      deliverables:['Clean accessible desk and work surfaces as agreed.','Sweep, vacuum or mop applicable floors.','Clean restrooms and agreed touchpoints.','Confirm the agreed checklist with the customer after the visit.'],
      questions:['What is the approximate office square footage and number of restrooms?','What Saturday and time window work for you?','How will the team obtain access, and are there any supplies or special surface requirements?'],
      price:'Pending owner quotation — no amount estimated.',
      schedule:'Saturday requested; date and availability pending confirmation.',
      limitations:'No deep cleaning, carpet extraction, supplies or additional areas included unless separately agreed. No price, date or delivery promise until the business approves.',
      reply:cleaningReply,
      status:'HUMAN REVIEW REQUIRED — NOT AN OFFER OR CONFIRMED BOOKING'
    };
    return {
      title:'Service proposal — scope to confirm',
      preparedFor:org,preparedBy:'AI Boss Mobility (sample)',
      context:request,
      solution:'Review the stated inquiry and agree on a defined outcome and workflow before preparing any commercial offer.',
      deliverables:['Confirm the specific customer outcome and current process.','Document agreed requirements, scope and review responsibilities.','Prepare a scoped proposal and acceptance checklist for owner review.'],
      questions:['What outcome would you consider successful?','Which process, information and tools may be used?','What timeline and constraints must be confirmed?'],
      price:'Pending owner quotation — no amount estimated.',
      schedule:'Pending scope and availability confirmation.',
      limitations:'This is a rules-based draft, not a verified service commitment. No third-party access, implementation, pricing or delivery promised.',
      reply:qualify(x).draft,
      status:'HUMAN REVIEW REQUIRED — NOT AN OFFER OR CONFIRMED BOOKING'
    };
  }
  function proposalText(p) {
    if(!p) return '';
    return [p.title,'Prepared for: '+p.preparedFor,'Prepared by: '+p.preparedBy,'Status: '+p.status,'Customer request: '+p.context,'Proposed solution: '+p.solution,'Deliverables:\n• '+p.deliverables.join('\n• '),'Details to confirm:\n• '+p.questions.join('\n• '),'Price: '+p.price,'Schedule: '+p.schedule,'Conditions: '+p.limitations,'Draft follow-up:\n'+p.reply].join('\n\n');
  }
  return {cases,qualify,proposalFor,proposalText};
});
