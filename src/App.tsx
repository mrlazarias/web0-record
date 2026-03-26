import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Circle,
  Download,
  RotateCcw,
  Square,
  Video,
  AlertCircle,
} from "lucide-react";

function formatElapsed(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600)
    .toString()
    .padStart(2, "0");
  const minutes = Math.floor((totalSeconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const seconds = Math.floor(totalSeconds % 60)
    .toString()
    .padStart(2, "0");

  return `${hours}:${minutes}:${seconds}`;
}

function getBrasiliaDateTime() {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

export default function App() {
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const sourceStreamRef = useRef<MediaStream | null>(null);
  const composedStreamRef = useRef<MediaStream | null>(null);
  const audioTrackRef = useRef<MediaStreamTrack | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const countdownIntervalRef = useRef<number | null>(null);
  const recordingIntervalRef = useRef<number | null>(null);
  const drawFrameRef = useRef<number | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("gravacao-webcam");
  const [brasiliaDateTime, setBrasiliaDateTime] = useState(getBrasiliaDateTime());

  const elapsedLabel = useMemo(() => formatElapsed(elapsedTime), [elapsedTime]);

  useEffect(() => {
    startCamera();

    return () => {
      cleanupIntervals();
      stopRecorder();
      stopComposedStream();
      stopCamera();
      stopDrawLoop();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!recordedBlob) return;

    if (recordedUrl) URL.revokeObjectURL(recordedUrl);

    const url = URL.createObjectURL(recordedBlob);
    setRecordedUrl(url);

    return () => URL.revokeObjectURL(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordedBlob]);

  const cleanupIntervals = () => {
    if (countdownIntervalRef.current) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    if (recordingIntervalRef.current) {
      window.clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
  };

  const stopDrawLoop = () => {
    if (drawFrameRef.current) {
      window.cancelAnimationFrame(drawFrameRef.current);
      drawFrameRef.current = null;
    }
  };

  const startCamera = async () => {
    try {
      setError("");

      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });

      sourceStreamRef.current = stream;
      const [audioTrack] = stream.getAudioTracks();
      audioTrackRef.current = audioTrack || null;

      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        await liveVideoRef.current.play().catch(() => null);
      }

      setCameraReady(true);
    } catch (err) {
      console.error(err);
      setError(
        "Não foi possível acessar a webcam/microfone. Libere as permissões do navegador e use localhost ou HTTPS."
      );
      setCameraReady(false);
    }
  };

  const stopCamera = () => {
    sourceStreamRef.current?.getTracks().forEach((track) => track.stop());
    sourceStreamRef.current = null;
    audioTrackRef.current = null;
    setCameraReady(false);
  };

  const stopComposedStream = () => {
    composedStreamRef.current?.getTracks().forEach((track) => track.stop());
    composedStreamRef.current = null;
  };

  const stopRecorder = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
  };

  const resetAll = () => {
    cleanupIntervals();
    stopDrawLoop();
    stopComposedStream();
    setIsPreparing(false);
    setIsRecording(false);
    setCountdown(3);
    setElapsedTime(0);
    setBrasiliaDateTime(getBrasiliaDateTime());
    chunksRef.current = [];

    if (recordedUrl) URL.revokeObjectURL(recordedUrl);

    setRecordedBlob(null);
    setRecordedUrl(null);
    setError("");
  };

  const startCountdownAndRecord = async () => {
    if (!sourceStreamRef.current) {
      await startCamera();
      if (!sourceStreamRef.current) return;
    }

    resetAll();
    setIsPreparing(true);
    setCountdown(3);

    let current = 3;

    countdownIntervalRef.current = window.setInterval(() => {
      current -= 1;
      setCountdown(current);

      if (current <= 0) {
        if (countdownIntervalRef.current) {
          window.clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }

        setIsPreparing(false);
        startRecording();
      }
    }, 1000);
  };

  const startCanvasComposition = () => {
    const video = liveVideoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas) return null;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const draw = () => {
      ctx.drawImage(video, 0, 0, width, height);

      const padding = Math.max(16, Math.round(width * 0.015));
      const boxHeight = Math.max(64, Math.round(height * 0.11));
      const boxY = height - boxHeight - padding;
      const boxWidth = Math.min(width - padding * 2, Math.round(width * 0.52));

      ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
      ctx.fillRect(padding, boxY, boxWidth, boxHeight);

      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.strokeRect(padding, boxY, boxWidth, boxHeight);

      const currentBrasiliaTime = getBrasiliaDateTime();
      setBrasiliaDateTime(currentBrasiliaTime);

      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.max(18, Math.round(width * 0.018))}px Arial`;
      ctx.fillText(`Brasília: ${currentBrasiliaTime}`, padding + 14, boxY + 28);

      ctx.fillStyle = "#ff4d4f";
      ctx.beginPath();
      ctx.arc(padding + 20, boxY + 48, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = `600 ${Math.max(18, Math.round(width * 0.018))}px Arial`;
      ctx.fillText(`Gravando: ${formatElapsed(elapsedTime)}`, padding + 34, boxY + 54);

      drawFrameRef.current = window.requestAnimationFrame(draw);
    };

    draw();

    const canvasStream = canvas.captureStream(30);
    if (audioTrackRef.current) {
      canvasStream.addTrack(audioTrackRef.current);
    }

    composedStreamRef.current = canvasStream;
    return canvasStream;
  };

  const startRecording = () => {
    try {
      setError("");
      chunksRef.current = [];
      setElapsedTime(0);
      setBrasiliaDateTime(getBrasiliaDateTime());

      const composedStream = startCanvasComposition();
      if (!composedStream) {
        setError("Não foi possível preparar o vídeo com sobreposição de data e hora.");
        return;
      }

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
        ? "video/webm;codecs=vp8,opus"
        : "video/webm";

      const recorder = new MediaRecorder(composedStream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "video/webm",
        });
        setRecordedBlob(blob);
        setIsRecording(false);
        cleanupIntervals();
        stopDrawLoop();
        stopComposedStream();
      };

      recorder.onerror = () => {
        setError("Ocorreu um erro durante a gravação.");
        setIsRecording(false);
        cleanupIntervals();
        stopDrawLoop();
        stopComposedStream();
      };

      recorder.start(250);
      setIsRecording(true);

      recordingIntervalRef.current = window.setInterval(() => {
        setElapsedTime((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error(err);
      setError("Não foi possível iniciar a gravação no seu navegador.");
      setIsRecording(false);
      cleanupIntervals();
      stopDrawLoop();
      stopComposedStream();
    }
  };

  const stopRecording = () => {
    cleanupIntervals();
    setIsPreparing(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const downloadVideo = () => {
    if (!recordedBlob) return;

    const safeName = (fileName || "gravacao-webcam")
      .trim()
      .replace(/[^a-zA-Z0-9-_]/g, "_");

    const extension = recordedBlob.type.includes("mp4") ? "mp4" : "webm";
    const url = URL.createObjectURL(recordedBlob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  };

  const cardStyle: React.CSSProperties = {
    background: "#ffffff",
    borderRadius: 20,
    padding: 20,
    boxShadow: "0 10px 30px rgba(0,0,0,0.08)",
    border: "1px solid #e5e7eb",
  };

  const buttonStyle: React.CSSProperties = {
    height: 44,
    borderRadius: 12,
    border: "none",
    padding: "0 16px",
    cursor: "pointer",
    fontWeight: 600,
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f8fafc",
        padding: 24,
        fontFamily:
          "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        color: "#0f172a",
      }}
    >
      <div
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "2fr 1fr",
          gap: 24,
        }}
      >
        <div style={cardStyle}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 16,
              alignItems: "flex-start",
              marginBottom: 20,
            }}
          >
            <div>
              <h1
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  fontSize: 28,
                  margin: 0,
                }}
              >
                <Video size={28} />
                Gravador de Webcam
              </h1>
              <p style={{ color: "#64748b", marginTop: 10 }}>
                Grave livremente e incorpore no vídeo a data e hora de Brasília e o contador de tempo gravado.
              </p>
            </div>

            <div
              style={{
                background: cameraReady ? "#dcfce7" : "#fee2e2",
                color: cameraReady ? "#166534" : "#991b1b",
                padding: "8px 12px",
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
            >
              {cameraReady ? "Câmera pronta" : "Sem acesso à câmera"}
            </div>
          </div>

          <div
            style={{
              position: "relative",
              overflow: "hidden",
              borderRadius: 24,
              background: "#000",
              aspectRatio: "16 / 9",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <video
              ref={liveVideoRef}
              autoPlay
              muted
              playsInline
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />

            <canvas ref={canvasRef} style={{ display: "none" }} />

            {isPreparing && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.55)",
                  color: "#fff",
                }}
              >
                <div style={{ textAlign: "center" }}>
                  <div
                    style={{
                      fontSize: 12,
                      textTransform: "uppercase",
                      letterSpacing: "0.2em",
                      opacity: 0.8,
                    }}
                  >
                    Gravando em
                  </div>
                  <div style={{ fontSize: 72, fontWeight: 800 }}>{countdown}</div>
                </div>
              </div>
            )}

            {isRecording && (
              <>
                <div
                  style={{
                    position: "absolute",
                    top: 16,
                    left: 16,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#dc2626",
                    color: "#fff",
                    borderRadius: 999,
                    padding: "8px 12px",
                    fontWeight: 700,
                  }}
                >
                  <Circle size={14} fill="white" />
                  REC
                </div>

                <div
                  style={{
                    position: "absolute",
                    left: 16,
                    bottom: 16,
                    background: "rgba(0,0,0,0.58)",
                    color: "#fff",
                    padding: "12px 14px",
                    borderRadius: 12,
                    border: "1px solid rgba(255,255,255,0.12)",
                    minWidth: 260,
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    Brasília: {brasiliaDateTime}
                  </div>
                  <div
                    style={{
                      marginTop: 8,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 15,
                      fontWeight: 600,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 999,
                        background: "#ff4d4f",
                        display: "inline-block",
                      }}
                    />
                    Gravando: {elapsedLabel}
                  </div>
                </div>
              </>
            )}

            {!cameraReady && !error && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(255,255,255,0.92)",
                }}
              >
                <Camera size={40} />
                <p style={{ marginTop: 12, fontSize: 18 }}>
                  Aguardando acesso à webcam
                </p>
              </div>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: 16,
              marginTop: 20,
            }}
          >
            <div
              style={{
                border: "1px solid #e5e7eb",
                borderRadius: 18,
                padding: 16,
                background: "#fff",
              }}
            >
              <div style={{ fontSize: 14, color: "#64748b" }}>Data e hora atual</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>
                {brasiliaDateTime}
              </div>
            </div>

            <div
              style={{
                border: "1px solid #e5e7eb",
                borderRadius: 18,
                padding: 16,
                background: "#fff",
              }}
            >
              <div style={{ fontSize: 14, color: "#64748b" }}>Tempo gravado</div>
              <div style={{ fontSize: 30, fontWeight: 700, marginTop: 6 }}>
                {elapsedLabel}
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: 24 }}>
          <div style={cardStyle}>
            <h2 style={{ marginTop: 0 }}>Configurações</h2>

            <div style={{ display: "grid", gap: 16 }}>
              <div>
                <label
                  htmlFor="filename"
                  style={{ display: "block", marginBottom: 8, fontWeight: 600 }}
                >
                  Nome do arquivo
                </label>
                <input
                  id="filename"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="gravacao-webcam"
                  disabled={isPreparing || isRecording}
                  style={{
                    width: "100%",
                    height: 44,
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    padding: "0 12px",
                    fontSize: 16,
                  }}
                />
              </div>

              <button
                onClick={startCountdownAndRecord}
                disabled={!cameraReady || isPreparing || isRecording}
                style={{
                  ...buttonStyle,
                  background: !cameraReady || isPreparing || isRecording ? "#cbd5e1" : "#0f172a",
                  color: "#fff",
                }}
              >
                <Circle size={16} style={{ marginRight: 8, verticalAlign: "middle" }} />
                Iniciar gravação
              </button>

              <button
                onClick={stopRecording}
                disabled={!isRecording}
                style={{
                  ...buttonStyle,
                  background: !isRecording ? "#e2e8f0" : "#475569",
                  color: "#fff",
                }}
              >
                <Square size={16} style={{ marginRight: 8, verticalAlign: "middle" }} />
                Parar gravação
              </button>

              <button
                onClick={resetAll}
                style={{
                  ...buttonStyle,
                  background: "#fff",
                  color: "#0f172a",
                  border: "1px solid #cbd5e1",
                }}
              >
                <RotateCcw size={16} style={{ marginRight: 8, verticalAlign: "middle" }} />
                Limpar gravação
              </button>
            </div>
          </div>

          <div style={cardStyle}>
            <h2 style={{ marginTop: 0 }}>Vídeo gravado</h2>

            {recordedUrl ? (
              <div style={{ display: "grid", gap: 16 }}>
                <video
                  ref={previewVideoRef}
                  controls
                  src={recordedUrl}
                  style={{
                    width: "100%",
                    borderRadius: 16,
                    border: "1px solid #e5e7eb",
                    background: "#000",
                  }}
                />
                <button
                  onClick={downloadVideo}
                  style={{
                    ...buttonStyle,
                    background: "#0f172a",
                    color: "#fff",
                    width: "100%",
                  }}
                >
                  <Download size={16} style={{ marginRight: 8, verticalAlign: "middle" }} />
                  Salvar no computador
                </button>
              </div>
            ) : (
              <p style={{ color: "#64748b" }}>Nenhum vídeo gravado ainda.</p>
            )}
          </div>

          {error && (
            <div
              style={{
                ...cardStyle,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
              }}
            >
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <AlertCircle size={18} />
                <div>{error}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
    