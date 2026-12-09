// Match the mirrored video with object-fit: cover, including cropped edges.
export function projectFacePoint(x, y, sourceWidth, sourceHeight, width, height) {
  const scale=Math.max(width/sourceWidth,height/sourceHeight);
  return {x:width-(x*sourceWidth*scale+(width-sourceWidth*scale)/2),y:y*sourceHeight*scale+(height-sourceHeight*scale)/2};
}
