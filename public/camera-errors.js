export function cameraFailure(name) {
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return {title:'Camera access is blocked',help:'Allow Camera in this site’s browser settings and in your device privacy settings, then retry. If no permission prompt appears in an in-app browser, copy the test link and open it in Chrome, Edge or Safari.'};
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return {title:'No camera was found',help:'Connect or enable a camera, then retry. A camera is required to open the test.'};
  if (name === 'NotReadableError' || name === 'TrackStartError') return {title:'The camera could not start',help:'Close other apps using the camera, check device camera permissions, then retry.'};
  if (name === 'OverconstrainedError') return {title:'Camera settings are not supported',help:'Try another camera or browser, then retry.'};
  return {title:'The camera could not start',help:'Check your browser and device camera settings, then retry. The test stays locked until the camera is active.'};
}
