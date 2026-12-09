// Head orientation only: this does not infer eye gaze or intent.
export function createFacingGate({turnDegrees=22,centreDegrees=15,pitchDegrees=25,centrePitchDegrees=18,pauseAfterMs=1200,resumeAfterMs=900}={}) {
  let active=false,badSince=null,goodSince=null;
  return {
    reset(){active=false;badSince=null;goodSince=null;},
    update({count,yaw,pitch},now){
      const reason=count===0?'absent':count!==1?'multiple':!Number.isFinite(yaw)||!Number.isFinite(pitch)?'tracking':Math.abs(yaw)>(active?turnDegrees:centreDegrees)||Math.abs(pitch)>(active?pitchDegrees:centrePitchDegrees)?'direction':'';
      if(reason){goodSince=null;if(badSince===null)badSince=now;if(now-badSince>=pauseAfterMs)active=false;}
      else {badSince=null;if(goodSince===null)goodSince=now;if(now-goodSince>=resumeAfterMs)active=true;}
      return {active,reason:reason||(!active?'centering':'')};
    },
  };
}
