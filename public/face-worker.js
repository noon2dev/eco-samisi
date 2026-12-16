// Classic worker: MediaPipe's WASM loader uses importScripts.
self.exports = {};
importScripts('/assets/vision/vision_bundle.js');
const { FaceLandmarker, FilesetResolver } = self.exports;
let estimateHeadPose, readBlendshapes, faceWidth;
let detector;
self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      ({ estimateHeadPose } = await import('/head-pose.js'));
      ({ readBlendshapes, faceWidth } = await import('/proctor-signals.js'));
      const files = await FilesetResolver.forVisionTasks('/assets/vision/wasm');
      detector = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/assets/vision/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'VIDEO', numFaces: 2, minFaceDetectionConfidence: .65,
        minFacePresenceConfidence: .65, minTrackingConfidence: .6,
        outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
      });
      self.postMessage({ type: 'ready' });
    } catch { self.postMessage({ type: 'error', message: 'Face checks unavailable. The test is locked.' }); }
    return;
  }
  if (data.type === 'frame') {
    const started = performance.now();
    try {
      const result = detector.detectForVideo(data.frame, data.timestamp);
      const matrix = result.facialTransformationMatrixes?.[0]?.data;
      const { yaw, pitch } = estimateHeadPose(matrix);
      const { gazeX, gazeDown, jawOpen } = readBlendshapes(result.faceBlendshapes?.[0]?.categories);
      const width = faceWidth(result.faceLandmarks[0]);
      const connections=FaceLandmarker.FACE_LANDMARKS_CONTOURS;
      const lines=new Float32Array(result.faceLandmarks.length*connections.length*4);
      let offset=0;
      for(const face of result.faceLandmarks)for(const {start,end} of connections){lines[offset++]=face[start].x;lines[offset++]=face[start].y;lines[offset++]=face[end].x;lines[offset++]=face[end].y;}
      self.postMessage({ type:'result', count:result.faceLandmarks.length, yaw, pitch, gazeX, gazeDown, jawOpen, faceWidth:width, lines, elapsed:performance.now()-started }, [lines.buffer]);
    } catch { self.postMessage({ type: 'error', message: 'Face checks stopped. Please restart the camera.' }); }
    finally { data.frame.close(); }
  }
};
