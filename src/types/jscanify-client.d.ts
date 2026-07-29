declare module "jscanify/client" {
  type Point = { x: number; y: number };
  type CvRuntime = import("@techstark/opencv-js").CV;
  type CvMat = InstanceType<CvRuntime["Mat"]>;

  export default class JScanify {
    findPaperContour(image: CvMat): CvMat | null;
    getCornerPoints(
      contour: CvMat,
      image?: CvMat,
    ): {
      topLeftCorner?: Point;
      topRightCorner?: Point;
      bottomLeftCorner?: Point;
      bottomRightCorner?: Point;
    };
    extractPaper(
      image: HTMLCanvasElement,
      width: number,
      height: number,
      corners?: {
        topLeftCorner: Point;
        topRightCorner: Point;
        bottomLeftCorner: Point;
        bottomRightCorner: Point;
      },
    ): HTMLCanvasElement | null;
  }
}
