// Classic worker: MediaPipe's WASM loader uses importScripts.
self.exports = {};
importScripts('/assets/vision/vision_bundle.js');
const { FaceLandmarker, FilesetResolver } = self.exports;
let estimateHeadPose;
let detector;
self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      ({ estimateHeadPose } = await import('/head-pose.js'));
      const files = await FilesetResolver.forVisionTasks('/assets/vision/wasm');
      detector = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/assets/vision/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'VIDEO', numFaces: 2, minFaceDetectionConfidence: .65,
        minFacePresenceConfidence: .65, minTrackingConfidence: .6,
        outputFaceBlendshapes: false, outputFacialTransformationMatrixes: true,
      });
      self.postMessage({ type: 'ready' });
    } catch { self.postMessage({ type: 'error', message: 'Face checks unavailable. You can still complete the test.' }); }
    return;
  }
  if (data.type === 'frame') {
    const started = performance.now();
    try {
      const result = detector.detectForVideo(data.frame, data.timestamp);
      const matrix = result.facialTransformationMatrixes?.[0]?.data;
      const { yaw, pitch } = estimateHeadPose(matrix);
      self.postMessage({ type: 'result', count: result.faceLandmarks.length, yaw, pitch, elapsed: performance.now() - started });
    } catch { self.postMessage({ type: 'error', message: 'Face checks stopped. Please restart the camera.' }); }
    finally { data.frame.close(); }
  }
};
