
// import React, { useEffect, useRef, useState } from "react";
// import * as tf from "@tensorflow/tfjs";
// import * as faceLandmarksDetection from "@tensorflow-models/face-landmarks-detection";
// import * as cocoSsd from "@tensorflow-models/coco-ssd";
// import { io } from "socket.io-client";

// const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || "http://localhost:4000";
// const isBrowser = typeof window !== "undefined" && typeof navigator !== "undefined";

// export default function Proctoring({ candidateName = "Candidate" }) {
//   const videoRef = useRef(null);
//   const canvasRef = useRef(null);

//   // models and runtime refs
//   const faceModelRef = useRef(null);
//   const objModelRef = useRef(null);
//   const socketRef = useRef(null);
//   const mediaRecorderRef = useRef(null);
//   const recordedChunksRef = useRef([]);

//   // mutable detection state
//   const analyzingRef = useRef(false);
//   const gazeAwayStartRef = useRef(null);
//   const noFaceStartRef = useRef(null);
//   const lastFaceCountRef = useRef(0);
//   const lastObjDetectAtRef = useRef(0);
//   const interviewIdRef = useRef(null);

//   // UI states
//   const [events, setEvents] = useState([]);
//   const [isRecording, setIsRecording] = useState(false);
//   const [modelsLoaded, setModelsLoaded] = useState(false);
//   const [serverConnected, setServerConnected] = useState(false);

//   useEffect(() => {
//     if (!isBrowser) return;

//     // init camera & media recorder
//     async function initCamera() {
//       try {
//         const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
//         if (videoRef.current) videoRef.current.srcObject = stream;

//         recordedChunksRef.current = [];
//         const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
//         recorder.ondataavailable = (e) => {
//           if (e.data && e.data.size) recordedChunksRef.current.push(e.data);
//         };
//         recorder.onstop = () => {
//           const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
//           // optional: save locally
//         };
//         mediaRecorderRef.current = recorder;
//       } catch (err) {
//         console.error("Camera init error:", err);
//         alert("Allow camera access and use Chrome/Edge for best compatibility.");
//       }
//     }
//     initCamera();

//     // socket
//     const s = io(BACKEND_URL, { transports: ["websocket"] });
//     socketRef.current = s;
//     s.on("connect", () => setServerConnected(true));
//     s.on("disconnect", () => setServerConnected(false));
//     s.on("interview-id", (d) => { if (d?.interviewId) interviewIdRef.current = d.interviewId; });

//     // cleanup
//     return () => { socketRef.current?.disconnect(); };
//   }, []);

//   const logEvent = (ev) => {
//     const e = { ...ev, ts: Date.now() };
//     setEvents((p) => [e, ...p]);
//     if (socketRef.current && socketRef.current.connected) {
//       socketRef.current.emit("proctor-event", { ...e, interviewId: interviewIdRef.current });
//     }
//   };

//   async function loadModels() {
//     if (modelsLoaded) return;

//     // face detection model
//     const model = faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh;
//     faceModelRef.current = await faceLandmarksDetection.createDetector(model, {
//       runtime: "mediapipe",
//       solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh",
//     });

//     // object detection
//     objModelRef.current = await cocoSsd.load();

//     setModelsLoaded(true);
//   }

//   function isLookingAway(landmarks, faceWidth) {
//     if (!landmarks || landmarks.length < 300) return false;

//     const nose = landmarks[1];
//     const leftEye = landmarks[33];
//     const rightEye = landmarks[263];
//     if (!nose || !leftEye || !rightEye) return false;

//     const midEyeX = (leftEye.x + rightEye.x) / 2;
//     const ndx = (nose.x - midEyeX) / faceWidth;
//     return Math.abs(ndx) > 0.06;
//   }

//   const startInterview = async () => {
//     if (!isBrowser) return alert("Run in browser to start interview.");

//     await loadModels();
//     socketRef.current?.emit("interview-start", { candidate: candidateName, ts: Date.now() });

//     if (mediaRecorderRef.current?.state === "inactive") {
//       recordedChunksRef.current = [];
//       mediaRecorderRef.current.start(1000);
//       setIsRecording(true);
//     }

//     gazeAwayStartRef.current = null;
//     noFaceStartRef.current = null;
//     lastFaceCountRef.current = 0;
//     lastObjDetectAtRef.current = 0;
//     analyzingRef.current = true;
//     requestAnimationFrame(analyzeLoop);
//   };

//   const stopInterview = async () => {
//     analyzingRef.current = false;
//     if (mediaRecorderRef.current?.state === "recording") {
//       mediaRecorderRef.current.stop();
//       setIsRecording(false);
//     }
//     socketRef.current?.emit("interview-end", { ts: Date.now(), interviewId: interviewIdRef.current });

//     if (interviewIdRef.current) {
//       const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
//       const fd = new FormData();
//       fd.append("video", blob, `interview-${interviewIdRef.current}.webm`);
//       fd.append("interviewId", interviewIdRef.current);
//       try { await fetch(`${BACKEND_URL}/upload-video`, { method: "POST", body: fd }); }
//       catch (err) { console.error("upload failed", err); }
//     }
//   };

//   async function analyzeLoop() {
//     if (!analyzingRef.current) return;
//     const v = videoRef.current;
//     const c = canvasRef.current;
//     if (!v || !c || !modelsLoaded) {
//       requestAnimationFrame(analyzeLoop);
//       return;
//     }
//     const ctx = c.getContext("2d");
//     c.width = v.videoWidth || 640;
//     c.height = v.videoHeight || 480;
//     ctx.drawImage(v, 0, 0, c.width, c.height);

//     const now = Date.now();

//     try {
//       const faces = await faceModelRef.current.estimateFaces(v);

//       if (faces && faces.length > 0) {
//         noFaceStartRef.current = null;

//         // multiple faces event
//         if (faces.length > 1 && lastFaceCountRef.current !== faces.length) {
//           logEvent({ type: "multiple_faces", detail: `count=${faces.length}` });
//         }
//         lastFaceCountRef.current = faces.length;

//         // process each face
//         faces.forEach((face, idx) => {
//           const box = face.box;
//           const landmarks = face.keypoints;

//           if (box) {
//             ctx.strokeStyle = idx === 0 ? "lime" : "orange";
//             ctx.lineWidth = 2;
//             ctx.strokeRect(box.xMin, box.yMin, box.width, box.height);
//           }

//           // gaze away for first face only
//           if (idx === 0 && isLookingAway(landmarks, box.width)) {
//             if (!gazeAwayStartRef.current) gazeAwayStartRef.current = now;
//             else if (now - gazeAwayStartRef.current >= 5000) {
//               logEvent({ type: "looking_away", detail: "away >5s" });
//               gazeAwayStartRef.current = null;
//             }
//           }
//         });
//       } else {
//         if (!noFaceStartRef.current) noFaceStartRef.current = now;
//         else if (now - noFaceStartRef.current >= 10000) {
//           logEvent({ type: "no_face", detail: "no face >10s" });
//           noFaceStartRef.current = null;
//         }
//         lastFaceCountRef.current = 0;
//       }
//     } catch (err) { console.error("face detection err", err); }

//     // object detection every 900ms
//     if (now - lastObjDetectAtRef.current > 900) {
//       lastObjDetectAtRef.current = now;
//       try {
//         const preds = await objModelRef.current.detect(v);
//         for (const p of preds) {
//           if (p.score < 0.5) continue;
//           if (["cell phone", "book", "laptop"].includes(p.class)) {
//             logEvent({ type: "object_detected", detail: `${p.class} ${(p.score*100).toFixed(0)}%` });
//             ctx.strokeStyle = "yellow";
//             ctx.lineWidth = 2;
//             ctx.strokeRect(p.bbox[0], p.bbox[1], p.bbox[2], p.bbox[3]);
//             ctx.fillStyle = "yellow";
//             ctx.fillText(`${p.class} ${(p.score*100).toFixed(0)}%`, p.bbox[0], Math.max(10, p.bbox[1]-4));
//           }
//         }
//       } catch (err) { console.error("object detection err", err); }
//     }

//     requestAnimationFrame(analyzeLoop);
//   }

//   const fetchReport = async () => {
//     if (!interviewIdRef.current) return alert("No interview id yet");
//     const res = await fetch(`${BACKEND_URL}/report/${interviewIdRef.current}`);
//     const json = await res.json();
//     console.log("Report:", json);
//     alert("Report fetched — check console");
//   };

//   return (
//     <div style={{ fontFamily: "system-ui, Arial", padding: 12 }}>
//       <h3>Proctoring — {candidateName}</h3>
//       <div style={{ display: "flex", gap: 12 }}>
//         {/* <div>
//           <video ref={videoRef} autoPlay muted playsInline style={{ width: 640, height: 480, background: "#000" }} />
//           <canvas ref={canvasRef} style={{ marginTop: -480, pointerEvents: "none" }} />
//         </div> */}
//         <div style={{ position: "relative", width: 640, height: 480 }}>
//           <video
//             ref={videoRef}
//             autoPlay
//             muted
//             playsInline
//             style={{ width: "100%", height: "100%", background: "#000" }}
//           />
//           <canvas
//             ref={canvasRef}
//             style={{
//               position: "absolute",
//               top: 0,
//               left: 0,
//               width: "100%",
//               height: "100%",
//               pointerEvents: "none",
//             }}
//           />
//         </div>

//         <div style={{ width: 340 }}>
//           <div style={{ marginBottom: 8 }}>
//             <button onClick={startInterview} disabled={isRecording}>Start</button>
//             <button onClick={stopInterview} disabled={!isRecording}>Stop</button>
//             <button onClick={fetchReport} disabled={!interviewIdRef.current}>Fetch Report</button>
//           </div>
//           <div>Server: {serverConnected ? "ok" : "disconnected"}</div>
//           <div>Models: {modelsLoaded ? "loaded" : "not loaded"}</div>
//           <div>Recording: {isRecording ? "yes" : "no"}</div>
//           <hr />
//           <div style={{ maxHeight: 360, overflow: "auto", border: "1px solid #eee", padding: 8 }}>
//             <h4>Events</h4>
//             <ul>
//               {events.map((e, i) => <li key={i}><small>{new Date(e.ts).toLocaleTimeString()}</small> — <b>{e.type}</b> {e.detail ? `— ${e.detail}` : ""}</li>)}
//             </ul>
//           </div>
//         </div>
//       </div>
//     </div>
//   );
// }
import React, { useEffect, useRef, useState } from "react";
import * as tf from "@tensorflow/tfjs";
import * as faceLandmarksDetection from "@tensorflow-models/face-landmarks-detection";
import * as cocoSsd from "@tensorflow-models/coco-ssd";
import { io } from "socket.io-client";
import './Proctoring.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || "http://localhost:4000";
const isBrowser = typeof window !== "undefined" && typeof navigator !== "undefined";

export default function Proctoring({ candidateName = "Candidate" }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  // models and runtime refs
  const faceModelRef = useRef(null);
  const objModelRef = useRef(null);
  const socketRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);

  // mutable detection state
  const analyzingRef = useRef(false);
  const gazeAwayStartRef = useRef(null);
  const noFaceStartRef = useRef(null);
  const lastFaceCountRef = useRef(0);
  const lastObjDetectAtRef = useRef(0);
  const interviewIdRef = useRef(null);
  const yawHistoryRef = useRef([]);

  // UI states
  const [events, setEvents] = useState([]);
  const [isRecording, setIsRecording] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [serverConnected, setServerConnected] = useState(false);

  useEffect(() => {
    if (!isBrowser) return;

    // init camera & media recorder
    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480 },
          audio: false,
        });
        if (videoRef.current) videoRef.current.srcObject = stream;

        recordedChunksRef.current = [];
        const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size) recordedChunksRef.current.push(e.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
          // optional: save locally
        };
        mediaRecorderRef.current = recorder;
      } catch (err) {
        console.error("Camera init error:", err);
        alert("Allow camera access and use Chrome/Edge for best compatibility.");
      }
    }
    initCamera();

    // socket
    const s = io(BACKEND_URL, { transports: ["websocket"] });
    socketRef.current = s;
    s.on("connect", () => setServerConnected(true));
    s.on("disconnect", () => setServerConnected(false));
    s.on("interview-id", (d) => {
      if (d?.interviewId) interviewIdRef.current = d.interviewId;
    });

    // cleanup
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  const logEvent = (ev) => {
    const e = { ...ev, ts: Date.now() };
    setEvents((p) => [e, ...p]);
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit("proctor-event", { ...e, interviewId: interviewIdRef.current });
    }
  };

  async function loadModels() {
    if (modelsLoaded) return;

    // ✅ face detection model with multi-face enabled
    const model = faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh;
    faceModelRef.current = await faceLandmarksDetection.createDetector(model, {
      runtime: "mediapipe",
      solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh",
      maxFaces: 5, // <--- allow multiple faces
    });

    // object detection
    objModelRef.current = await cocoSsd.load();

    setModelsLoaded(true);
  }

function isLookingAway(landmarks) {
  if (!landmarks || landmarks.length < 300) return false;

  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const nose = landmarks[1];
  if (!nose || !leftEye || !rightEye) return false;

  // horizontal offset normalized by eye distance
  const eyeDist = rightEye.x - leftEye.x;
  const dx = (nose.x - (leftEye.x + rightEye.x) / 2) / eyeDist;

  // push into history (~0.6s at 30fps => 18 frames)
  yawHistoryRef.current.push(dx);
  if (yawHistoryRef.current.length > 18) yawHistoryRef.current.shift();

  // compute average of last frames
  const avgDx = yawHistoryRef.current.reduce((s, v) => s + v, 0) / yawHistoryRef.current.length;

  // threshold: moderate turn
  const LOOK_AWAY_THRESHOLD = 0.18; // moderate turn triggers
  return Math.abs(avgDx) > LOOK_AWAY_THRESHOLD;
}




  const startInterview = async () => {
    if (!isBrowser) return alert("Run in browser to start interview.");

    await loadModels();
    socketRef.current?.emit("interview-start", { candidate: candidateName, ts: Date.now() });

    if (mediaRecorderRef.current?.state === "inactive") {
      recordedChunksRef.current = [];
      mediaRecorderRef.current.start(1000);
      setIsRecording(true);
    }

    gazeAwayStartRef.current = null;
    noFaceStartRef.current = null;
    lastFaceCountRef.current = 0;
    lastObjDetectAtRef.current = 0;
    analyzingRef.current = true;
    requestAnimationFrame(analyzeLoop);
  };

  const stopInterview = async () => {
    analyzingRef.current = false;
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
    socketRef.current?.emit("interview-end", { ts: Date.now(), interviewId: interviewIdRef.current });

    if (interviewIdRef.current) {
      const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
      const fd = new FormData();
      fd.append("video", blob, `interview-${interviewIdRef.current}.webm`);
      fd.append("interviewId", interviewIdRef.current);
      try {
        await fetch(`${BACKEND_URL}/upload-video`, { method: "POST", body: fd });
      } catch (err) {
        console.error("upload failed", err);
      }
    }
  };

  async function analyzeLoop() {
    if (!analyzingRef.current) return;
    const v = videoRef.current;
    const c = canvasRef.current;
    if (!v || !c || !modelsLoaded) {
      requestAnimationFrame(analyzeLoop);
      return;
    }
    const ctx = c.getContext("2d");
    c.width = v.videoWidth || 640;
    c.height = v.videoHeight || 480;
    ctx.drawImage(v, 0, 0, c.width, c.height);

    const now = Date.now();

    try {
      const faces = await faceModelRef.current.estimateFaces(v);

      if (faces && faces.length > 0) {
        noFaceStartRef.current = null;

        // multiple faces event
        if (faces.length > 1 && lastFaceCountRef.current !== faces.length) {
          logEvent({ type: "multiple_faces", detail: `count=${faces.length}` });
        }
        lastFaceCountRef.current = faces.length;

        // process each face
        faces.forEach((face, idx) => {
          const box = face.box;
          const landmarks = face.keypoints;

          if (box) {
            ctx.strokeStyle = idx === 0 ? "lime" : "orange";
            ctx.lineWidth = 2;
            ctx.strokeRect(box.xMin, box.yMin, box.width, box.height);
          }

          // gaze away for first face only
          if (idx === 0 && isLookingAway(landmarks, box.width)) {
            if (!gazeAwayStartRef.current) gazeAwayStartRef.current = now;
            else if (now - gazeAwayStartRef.current >= 5000) {
              logEvent({ type: "looking_away", detail: "away >5s" });
              gazeAwayStartRef.current = null;
            }
          }
        });
      } else {
        if (!noFaceStartRef.current) noFaceStartRef.current = now;
        else if (now - noFaceStartRef.current >= 10000) {
          logEvent({ type: "no_face", detail: "no face >10s" });
          noFaceStartRef.current = null;
        }
        lastFaceCountRef.current = 0;
      }
    } catch (err) {
      console.error("face detection err", err);
    }

    // object detection every 900ms
    if (now - lastObjDetectAtRef.current > 900) {
      lastObjDetectAtRef.current = now;
      try {
        const preds = await objModelRef.current.detect(v);
        for (const p of preds) {
          if (p.score < 0.5) continue;
          if (["cell phone", "book", "laptop"].includes(p.class)) {
            logEvent({
              type: "object_detected",
              detail: `${p.class} ${(p.score * 100).toFixed(0)}%`,
            });
            ctx.strokeStyle = "yellow";
            ctx.lineWidth = 2;
            ctx.strokeRect(p.bbox[0], p.bbox[1], p.bbox[2], p.bbox[3]);
            ctx.fillStyle = "yellow";
            ctx.fillText(
              `${p.class} ${(p.score * 100).toFixed(0)}%`,
              p.bbox[0],
              Math.max(10, p.bbox[1] - 4)
            );
          }
        }
      } catch (err) {
        console.error("object detection err", err);
      }
    }

    requestAnimationFrame(analyzeLoop);
  }

  const fetchReport = async () => {
  if (!interviewIdRef.current) return alert("No interview id yet");
  
  try {
    const res = await fetch(`${BACKEND_URL}/report/${interviewIdRef.current}`);
    if (!res.ok) throw new Error("Failed to fetch report");
    
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `interview-report-${interviewIdRef.current}.json`; // or .txt/.csv depending on your backend
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Failed to download report:", err);
    alert("Failed to download report. Check console for details.");
  }
};

  // return (
  //   <div style={{ fontFamily: "system-ui, Arial", padding: 12 }}>
  //     <h3>Proctoring — {candidateName}</h3>
  //     <div style={{ display: "flex", gap: 12 }}>
  //       <div style={{ position: "relative", width: 640, height: 480 }}>
  //         <video
  //           ref={videoRef}
  //           autoPlay
  //           muted
  //           playsInline
  //           style={{ width: "100%", height: "100%", background: "#000" }}
  //         />
  //         <canvas
  //           ref={canvasRef}
  //           style={{
  //             position: "absolute",
  //             top: 0,
  //             left: 0,
  //             width: "100%",
  //             height: "100%",
  //             pointerEvents: "none",
  //           }}
  //         />
  //       </div>

  //       <div style={{ width: 340 }}>
  //         <div style={{ marginBottom: 8 }}>
  //           <button onClick={startInterview} disabled={isRecording}>
  //             Start
  //           </button>
  //           <button onClick={stopInterview} disabled={!isRecording}>
  //             Stop
  //           </button>
  //           <button onClick={fetchReport} disabled={!interviewIdRef.current}>
  //             Fetch Report
  //           </button>
  //         </div>
  //         <div>Server: {serverConnected ? "ok" : "disconnected"}</div>
  //         <div>Models: {modelsLoaded ? "loaded" : "not loaded"}</div>
  //         <div>Recording: {isRecording ? "yes" : "no"}</div>
  //         <hr />
  //         <div
  //           style={{
  //             maxHeight: 360,
  //             overflow: "auto",
  //             border: "1px solid #eee",
  //             padding: 8,
  //           }}
  //         >
  //           <h4>Events</h4>
  //           <ul>
  //             {events.map((e, i) => (
  //               <li key={i}>
  //                 <small>{new Date(e.ts).toLocaleTimeString()}</small> —{" "}
  //                 <b>{e.type}</b> {e.detail ? `— ${e.detail}` : ""}
  //               </li>
  //             ))}
  //           </ul>
  //         </div>
  //       </div>
  //     </div>
  //   </div>
  // );
  return (
  <div className="proctoring-container">
    <h3>Proctoring — {candidateName}</h3>

    <div className="video-wrapper">
      <video ref={videoRef} autoPlay muted playsInline />
      <canvas ref={canvasRef} />
    </div>

    <div className="controls">
      <button onClick={startInterview} disabled={isRecording}>Start</button>
      <button onClick={stopInterview} disabled={!isRecording}>Stop</button>
      <button onClick={fetchReport} disabled={!interviewIdRef.current}>Fetch Report</button>
    </div>

    <div className="info-panel">
      <div>Server: {serverConnected ? "ok" : "disconnected"}</div>
      <div>Models: {modelsLoaded ? "loaded" : "not loaded"}</div>
      <div>Recording: {isRecording ? "yes" : "no"}</div>
    </div>

    <div className="events-container">
      <h4>Events</h4>
      <ul>
        {events.map((e, i) => (
          <li key={i}>
            <small>{new Date(e.ts).toLocaleTimeString()}</small> — 
            <b>{e.type}</b> {e.detail ? `— ${e.detail}` : ""}
          </li>
        ))}
      </ul>
    </div>
  </div>
);
}
