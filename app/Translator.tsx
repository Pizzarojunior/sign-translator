"use client";

import { useEffect, useRef, useState } from "react";

type HandsResult = {
  image: CanvasImageSource;
  multiHandLandmarks?: Array<Array<{ x: number; y: number; z: number }>>;
};

export default function Translator() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handsRef = useRef<any>(null);
  const cameraRef = useRef<any>(null);
  const [active, setActive] = useState(false);
  const [translation, setTranslation] = useState("Waiting for a sign…");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;

    async function setup() {
      try {
        const [{ Hands }, { Camera }, { drawConnectors, drawLandmarks }, { HAND_CONNECTIONS }] = await Promise.all([
          import("@mediapipe/hands"),
          import("@mediapipe/camera_utils"),
          import("@mediapipe/drawing_utils"),
          import("@mediapipe/hands"),
        ]);

        if (!mounted || !videoRef.current || !canvasRef.current) return;

        const hands = new Hands({
          locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        });

        hands.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });

        hands.onResults((result: HandsResult) => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const context = canvas.getContext("2d");
          if (!context) return;

          canvas.width = result.image.width as number;
          canvas.height = result.image.height as number;
          context.save();
          context.clearRect(0, 0, canvas.width, canvas.height);

          if (result.multiHandLandmarks?.length) {
            for (const landmarks of result.multiHandLandmarks) {
              drawConnectors(context, landmarks, HAND_CONNECTIONS, { color: "#5570ff", lineWidth: 3 });
              drawLandmarks(context, landmarks, { color: "#ffffff", fillColor: "#36be77", lineWidth: 1, radius: 3 });
            }

            const fingersUp = countExtendedFingers(result.multiHandLandmarks[0]);
            const guesses = [
              { at: 5, text: "Yes" },
              { at: 4, text: "Thank you" },
              { at: 1, text: "Stop" },
              { at: 3, text: "I love you" },
              { at: 0, text: "No sign" },
            ] as const;
            const guess = guesses.find((item) => item.at === fingersUp) ?? { text: "Signal detected" };
            setTranslation(guess.text);
            setConfidence(fingersUp === 0 ? null : 0.72);
          } else {
            setTranslation("Waiting for a sign…");
            setConfidence(null);
          }
          context.restore();
        });

        handsRef.current = hands;

        const camera = new Camera(videoRef.current, {
          onFrame: async () => {
            await hands.send({ image: videoRef.current! });
          },
          width: 1280,
          height: 800,
        });
        cameraRef.current = camera;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to initialize the translator.");
      }
    }

    setup();
    return () => {
      mounted = false;
      cameraRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      handsRef.current?.close();
    };
  }, []);

  async function startCamera() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 800 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      await cameraRef.current?.start();
      setActive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Camera permission was denied.");
    }
  }

  function stopCamera() {
    cameraRef.current?.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setActive(false);
    setTranslation("Waiting for a sign…");
    setConfidence(null);
  }

  function speak() {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(translation));
  }

  function copyText() {
    navigator.clipboard?.writeText(translation);
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark">ASL</div> Sign Translator</div>
        <div className="status"><span className="status-dot" /> {active ? "Camera active" : "Ready"}</div>
      </header>

      <div className="workspace">
        <h1>ASL Sign Translator</h1>
        <p className="subtitle">Point your hand at the camera to detect a gesture.</p>

        <div className="grid">
          <section className="card camera-card">
            <div className="camera-head">
              <strong>⌁ Live camera</strong>
              {active && <span className="recording">● LIVE</span>}
            </div>
            <div className="camera">
              <video ref={videoRef} muted playsInline />
              <canvas ref={canvasRef} />
              {!active && (
                <div className="camera-placeholder"><span>◉</span><b>Camera is off</b></div>
              )}
            </div>
            <div className="controls">
              {!active ? (
                <button className="primary" onClick={startCamera}>Start camera</button>
              ) : (
                <button className="danger" onClick={stopCamera}>Stop camera</button>
              )}
            </div>
          </section>

          <aside className="card output">
            <div className="output-head"><strong>Translation</strong><span>English</span></div>
            <div className="output-body">
              <div className="translation" aria-live="polite">{translation}</div>
              {confidence !== null && <div className="confidence">Demo confidence: {Math.round(confidence * 100)}%</div>}
            </div>
            <div className="output-footer">
              <button className="secondary" onClick={speak}>🔊 Speak</button>
              <button className="secondary" onClick={copyText}>Copy</button>
            </div>
          </aside>
        </div>

        {error && <div className="notice" role="alert">{error}</div>}
        <div className="notice"><b>Demo limitation:</b> Finger counts are a simple placeholder. Use a trained, community-approved model for reliable recognition.</div>
      </div>
    </div>
  );
}

function countExtendedFingers(hand: Array<{ x: number; y: number; z: number }>) {
  const tips = [8, 12, 16, 20];
  const pips = [6, 10, 14, 18];
  let count = 0;

  for (let i = 0; i < tips.length; i++) {
    if (hand[tips[i]].y < hand[pips[i]].y) count++;
  }

  const thumb = hand[4];
  const thumbBase = hand[2];
  if (Math.abs(thumb.x - thumbBase.x) > 0.055) count++;
  return count;
}
