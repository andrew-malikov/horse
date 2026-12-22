import type { Page } from "@playwright/test";

export const meetingId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

export const meetingUrl = `https://chatzone.o3t.ru/meet/${meetingId}`;

export const pendingMeetings = (page: Page) => page.getByRole("list", { name: "Pending meetings" });

export const meetingRow = (page: Page, title: string) =>
  pendingMeetings(page).getByRole("listitem").filter({ hasText: title });

// Load the packaged SDK and replace the network boundary before Horse calls connect.
export async function meetingFixture(page: Page, failure?: string) {
  await page.routeWebSocket(/wss:.*meetzone/, (socket) => socket.close());
  await page.route(/lib-jitsi-meet\.min\.js$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      contentType: "text/javascript",
      body:
        (await response.text()) +
        `
;(() => {
const failure=${JSON.stringify(failure)};
const sdk=window.JitsiMeetJS;
const {conference:e,connection:c,connectionQuality:q}=sdk.events;
const canvas=document.createElement("canvas");
const stream=canvas.captureStream(15);
const paint=canvas.getContext("2d");
paint.fillStyle="#25b541";
setInterval(()=>paint.fillRect(0,0,canvas.width,canvas.height),100);
const desktop=document.createElement("canvas");
navigator.mediaDevices.getDisplayMedia=async()=>{
 const screen=desktop.captureStream(12);
 window.addEventListener("fixture-end-capture",()=>screen.getVideoTracks()[0].stop(),{once:true});
 return screen;
};
function track(video,local){
 const media=local?canvas.captureStream(15):stream;
 return {isVideoTrack:()=>video,isLocal:()=>local,isMuted:()=>false,getVideoType:()=>video?"camera":undefined,getTrack:()=>media.getVideoTracks()[0],getId:()=>video?"video":"audio",
 attach(el){if(video)el.srcObject=media;else el.dataset.fixtureAudio=""},detach(el){el.srcObject=null},on(){},async dispose(){}}
}
const alice={getIdentity:()=>undefined,getDisplayName:()=>"Alice Liddell",getProperty:()=>0,getTracks:()=>tracks};
const tracks=[track(true,false),track(false,false)];
const bob={getIdentity:()=>undefined,getDisplayName:()=>"Bob Smith",getProperty:()=>0,getTracks:()=>[]};
sdk.createLocalTracks=async ({devices,micDeviceId})=>{
 if(devices[0]==="audio" && micDeviceId==="unplugged") throw Object.assign(new Error(),{name:"gum.constraint_failed"});
 return [track(devices[0]==="video",true)];
};
sdk.JitsiConnection=class{
 callbacks={};
 addEventListener(key,callback){this.callbacks[key]=callback}
 connect(){this.callbacks[failure==="signaling"?c.CONNECTION_FAILED:c.CONNECTION_ESTABLISHED]()}
 disconnect(){window.dispatchEvent(new CustomEvent("fixture-disconnect",{detail:this.left}))}
 initJitsiConference(id,options){
 const connection=this;
 const breakout=id==="other" && options.customDomain==="breakout.meet.jitsi";
 const handlers={};
 let presence;
 function status(active){
 const packet=new DOMParser().parseFromString('<presence from="focus"><jmr-transcribing-status status="'+(active?'on':'off')+'"/></presence>',"text/xml");
 presence(packet.documentElement);
 }
 function record(active){handlers[e.RECORDER_STATE_CHANGED]({getStatus:()=>active?"on":"off",getID:()=>"recording"})}

 const speak=(event)=>{ if(event.detail==="alice")return handlers[e.TRACK_AUDIO_LEVEL_CHANGED]("alice",0.7); handlers[e.USER_JOINED]("bob",bob);handlers[e.TRACK_AUDIO_LEVEL_CHANGED]("bob",0.8) };
 const knock=()=>{
 handlers[e.LOBBY_USER_JOINED]("a","Amy");
 handlers[e.LOBBY_USER_JOINED]("b","Ben");
 handlers[e.LOBBY_USER_JOINED]("c","Cara");
 handlers[e.LOBBY_USER_LEFT]("c");
 };
 return {
 isModerator:()=>true,
 lobbyApproveAccess(id){if(id==="a")handlers[e.LOBBY_USER_LEFT](id)},
 lobbyDenyAccess(id){if(id==="b")handlers[e.LOBBY_USER_LEFT](id)},
 room:{roomjid:id+"@"+(options.customDomain||"muc.meet.jitsi"),focusMucJid:"focus",connection:{addHandler(fn){presence=fn},deleteHandler(){},async sendIQ2(iq){
 const command=iq.firstElementChild;
 // Strophe serializes attributes, not namespaceURI.
 if(iq.getAttribute("xmlns")!=="jabber:client" || command.getAttribute("xmlns")!=="http://jitsi.org/protocol/"+command.localName)
 return handlers[e.CONFERENCE_FAILED]();
 if(command.localName==="jibri"){
 if(command.getAttribute("action")!=="stop"||command.getAttribute("session_id")!=="recording"||command.getAttribute("recording_mode")!=="file")throw Error();
 return record(false);
 }
 if(command.getAttribute("action")==="start"&&command.getAttribute("preset")!=="MEETING_SUMMARY")throw Error();
 status(command.getAttribute("action")==="start");
 }}},
 getBreakoutRooms(){return {isSupported:()=>true,createBreakoutRoom(subject){
 handlers[e.BREAKOUT_ROOMS_UPDATED]({rooms:{main:{jid:id+"@muc.meet.jitsi",isMainRoom:true},other:{jid:"other@breakout.meet.jitsi",name:subject,participants:{}}}});
 }}},
 async startRecording(){record(true)},async stopRecording(){throw Error("Missing session_id")},
 on(key,fn){handlers[key]=fn},setDisplayName(){},myUserId:()=>"me",getParticipants:()=>[],getParticipantById:id=>id==="alice"?alice:bob,
 async addTrack(track){
 if(track.getVideoType()!=="desktop")return;
 track.setConference(this);
 this._setTrackMuteStatus(track,false);
 },
 _setTrackMuteStatus(track,muted){
 document.body.toggleAttribute("data-peer-sees-screen",!muted);
 },
 async _removeLocalTrackFromPc(){},
 _sendBridgeVideoTypeMessage(){},
 async removeTrack(track){
 if(track.getVideoType()!=="desktop")return;
 // JitsiConference.replaceTrack skips the mute notification for inactive streams.
 if(!track.isMuted())track._sendMuteStatus(true);
 track.setConference(null);
 },
 setLocalParticipantProperty(){},sendEndpointMessage(){},sendMessage(){},
 join(){
 if(failure==="closed")return handlers[e.CONFERENCE_LEFT]();
 if(failure==="unavailable")return;
 handlers[e.CONFERENCE_JOINED]();
 if(breakout)return;
 handlers[e.USER_JOINED]("alice",alice);
 handlers[q.REMOTE_STATS_UPDATED]("alice",{connectionQuality:87,jvbRTT:48});
 handlers[e.TRACK_AUDIO_LEVEL_CHANGED]("alice",0.7);
 for(let i=1;i<=3;i++)handlers[e.MESSAGE_RECEIVED]("alice","Hello "+i);
 handlers[q.LOCAL_STATS_UPDATED]({connectionQuality:95,jvbRTT:24,packetLoss:{total:0}});
 window.addEventListener("fixture-share",()=>{
 const slide=document.createElement("canvas");
 slide.width=slide.height=200;
 const context=slide.getContext("2d");
 context.fillStyle="blue";
 const media=slide.captureStream(12);
 const paintSlide=setInterval(()=>context.fillRect(0,0,200,200),100);
 tracks.push({...track(true,false),getVideoType:()=>"desktop",getId:()=>"slides",attach(el){el.srcObject=media}});
 handlers[e.TRACK_ADDED]();
 window.addEventListener("fixture-stop-share",()=>{
 clearInterval(paintSlide);
 tracks.pop();
 handlers[e.TRACK_REMOVED]();
 },{once:true});
 },{once:true});
 window.addEventListener("fixture-comment",()=>{
 handlers[e.MESSAGE_RECEIVED]("alice","See the chart");
 handlers[e.ENDPOINT_MESSAGE_RECEIVED](alice,{name:"endpoint-reaction",reactions:["clap"]});
 },{once:true});
 window.addEventListener("fixture-crowd",()=>{
 for(const name of ["Ben","Cara","Dan","Eve","Finn"]) handlers[e.USER_JOINED](name,{...bob,getDisplayName:()=>name});
 },{once:true});
 window.addEventListener("fixture-speaker",speak);
 window.addEventListener("fixture-knock",knock,{once:true});
 window.addEventListener("fixture-alone",()=>handlers[e.USER_LEFT]("alice"),{once:true});
 },
 async leave(){await new Promise(resolve=>setTimeout(resolve,10));connection.left=id;handlers[e.CONFERENCE_LEFT]();window.removeEventListener("fixture-speaker",speak);window.removeEventListener("fixture-knock",knock)}
 }
 }
};
})();`,
    });
  });
}
