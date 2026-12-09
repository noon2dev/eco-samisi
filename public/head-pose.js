// The face transform is column-major. These are approximate head angles,
// not eye tracking or a measure of a student's attention.
export function estimateHeadPose(matrix) {
  if (!matrix || matrix.length !== 16 || !Array.from(matrix).every(Number.isFinite)) return { yaw: null, pitch: null };
  return {
    yaw: Math.atan2(matrix[8], matrix[10]) * 180 / Math.PI,
    pitch: Math.atan2(-matrix[9], Math.hypot(matrix[8], matrix[10])) * 180 / Math.PI,
  };
}
