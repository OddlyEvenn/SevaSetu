"use client";

import { useEffect, useState, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Default fallback road path along University Rd (Navrangpura, Ahmedabad)
const ROAD_PATH: [number, number][] = [
    [23.0381, 72.5544],
    [23.0382, 72.5535],
    [23.0383, 72.5510],
    [23.0385, 72.5485],
    [23.0386, 72.5460],
    [23.0388, 72.5435],
    [23.0390, 72.5410],
    [23.0393, 72.5385],
    [23.0395, 72.5350],
    [23.0397, 72.5330],
    [23.0398, 72.5318],
];

function RecenterMap({ position }: { position: [number, number] }) {
    const map = useMap();
    useEffect(() => {
        map.setView(position, 16);
    }, [position, map]);
    return null;
}

function InternalMapControls({ isSatellite, setIsSatellite }: { isSatellite: boolean; setIsSatellite: (s: boolean) => void }) {
    const map = useMap();
    return (
        <div className="absolute top-4 right-4 sm:top-8 sm:right-8 z-[1000] flex flex-col gap-2 sm:gap-3 animate-fade-in" style={{ animationDelay: "0.2s", pointerEvents: "auto" }}>
            <button
                onClick={() => map.zoomIn()}
                className="h-10 w-10 sm:h-14 sm:w-14 bg-white/90 backdrop-blur-md rounded-xl sm:rounded-2xl shadow-xl flex items-center justify-center text-sm sm:text-xl border border-white/50 hover:bg-white transition-all hover:scale-105 active:scale-95"
            >
                ➕
            </button>
            <button
                onClick={() => map.zoomOut()}
                className="h-10 w-10 sm:h-14 sm:w-14 bg-white/90 backdrop-blur-md rounded-xl sm:rounded-2xl shadow-xl flex items-center justify-center text-sm sm:text-xl border border-white/50 hover:bg-white transition-all hover:scale-105 active:scale-95"
            >
                ➖
            </button>
            <button
                onClick={() => setIsSatellite(!isSatellite)}
                className={`h-10 w-10 sm:h-14 sm:w-14 rounded-xl sm:rounded-2xl shadow-xl flex items-center justify-center text-sm sm:text-xl transition-all hover:scale-110 shadow-blue-500/30 ${isSatellite ? "bg-emerald-500 text-white" : "bg-blue-600 text-white"}`}
            >
                {isSatellite ? "🏙️" : "🛰️"}
            </button>
        </div>
    );
}

export default function LiveVehicleMap({
    vehicleName,
    initialLat,
    initialLng,
}: {
    vehicleName: string;
    initialLat?: number | null;
    initialLng?: number | null;
}) {
    const fallbackPos: [number, number] = useMemo(
        () =>
            typeof initialLat === "number" && typeof initialLng === "number"
                ? [initialLat, initialLng]
                : ROAD_PATH[0],
        [initialLat, initialLng]
    );

    const [routePath, setRoutePath] = useState<[number, number][]>(() =>
        typeof initialLat === "number" && typeof initialLng === "number"
            ? [[initialLat, initialLng]]
            : ROAD_PATH
    );
    const [currentPos, setCurrentPos] = useState<[number, number]>(fallbackPos);
    const [rotation, setRotation] = useState(0);
    const [isSatellite, setIsSatellite] = useState(false);

    // Fetch real road-snapped route around the vehicle's coordinates via OSRM
    useEffect(() => {
        if (typeof initialLat !== "number" || typeof initialLng !== "number") {
            return;
        }

        const controller = new AbortController();
        const url = `https://router.project-osrm.org/route/v1/driving/${initialLng},${initialLat};${initialLng + 0.006},${initialLat + 0.004};${initialLng + 0.003},${initialLat - 0.004};${initialLng},${initialLat}?overview=full&geometries=geojson`;

        fetch(url, { signal: controller.signal })
            .then((res) => res.json())
            .then((data) => {
                const coords = data?.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
                if (coords && coords.length >= 2) {
                    const latLngPath: [number, number][] = coords.map(([lng, lat]) => [lat, lng]);
                    setRoutePath(latLngPath);
                    setCurrentPos(latLngPath[0]);
                } else {
                    setRoutePath(ROAD_PATH);
                    setCurrentPos(ROAD_PATH[0]);
                }
            })
            .catch((err) => {
                if (err?.name !== "AbortError") {
                    setRoutePath(ROAD_PATH);
                    setCurrentPos(ROAD_PATH[0]);
                }
            });

        return () => controller.abort();
    }, [initialLat, initialLng]);

    // Constant-speed animation along road segments
    useEffect(() => {
        if (routePath.length < 2) return;

        let segIndex = 0;
        let segProgress = 0;
        const STEP_DEGREES = 0.00008; // Constant visual speed along road

        const interval = setInterval(() => {
            const start = routePath[segIndex];
            const end = routePath[segIndex + 1];
            const dLat = end[0] - start[0];
            const dLng = end[1] - start[1];
            const segLen = Math.hypot(dLat, dLng);

            if (segLen < 1e-7) {
                segIndex = (segIndex + 1) % (routePath.length - 1);
                segProgress = 0;
                return;
            }

            segProgress += STEP_DEGREES / segLen;
            while (segProgress >= 1) {
                segProgress -= 1;
                segIndex = (segIndex + 1) % (routePath.length - 1);
            }

            const s = routePath[segIndex];
            const e = routePath[segIndex + 1];
            const lat = s[0] + (e[0] - s[0]) * segProgress;
            const lng = s[1] + (e[1] - s[1]) * segProgress;

            const angle = Math.atan2(e[1] - s[1], e[0] - s[0]) * (180 / Math.PI);
            setRotation(90 - angle);
            setCurrentPos([lat, lng]);
        }, 80);

        return () => clearInterval(interval);
    }, [routePath]);

    const vehicleIcon = useMemo(() => {
        if (typeof window === "undefined") return null;
        return L.divIcon({
            className: "bg-transparent",
            html: `
                <div class="relative group" style="transform: rotate(${rotation - 90}deg); transition: transform 0.1s linear;">
                    <div class="h-12 w-12 bg-blue-600 rounded-full border-4 border-white shadow-2xl flex items-center justify-center text-xl hover:scale-110 transition-transform">
                        ${vehicleName.toLowerCase().includes("water") ? "💧" : "🚛"}
                    </div>
                </div>
            `,
            iconSize: [48, 48],
            iconAnchor: [24, 24],
        });
    }, [rotation, vehicleName]);

    if (!vehicleIcon) return null;

    return (
        <div className="relative h-full w-full overflow-hidden bg-slate-50">
            {/* Glassmorphism Header Overlay */}
            <div className="absolute top-4 left-4 sm:top-8 sm:left-8 z-[1000] animate-fade-in pointer-events-none">
                <div className="backdrop-blur-xl bg-white/80 border border-white/40 rounded-2xl sm:rounded-3xl px-4 py-3 sm:px-6 sm:py-4 shadow-[0_8px_32px_0_rgba(31,38,135,0.07)]">
                    <div className="flex items-center gap-3 sm:gap-4">
                        <div className="h-2 w-2 sm:h-3 sm:w-3 rounded-full bg-blue-500 animate-pulse ring-4 ring-blue-500/20" />
                        <div>
                            <p className="text-[8px] sm:text-[10px] font-black text-blue-600 uppercase tracking-[0.2em] leading-none mb-1">Fleet Surveillance</p>
                            <p className="text-base sm:text-xl font-black text-slate-900 leading-none">{vehicleName}</p>
                        </div>
                    </div>
                </div>
            </div>

            <MapContainer
                center={fallbackPos}
                zoom={16}
                scrollWheelZoom={true}
                className="h-full w-full"
                zoomControl={false}
            >
                <TileLayer
                    url={isSatellite
                        ? "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                        : "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
                    }
                    attribution="&copy; Google Maps"
                />

                {routePath.length >= 2 && (
                    <Polyline
                        positions={routePath}
                        color={isSatellite ? "#fde047" : "#2563eb"}
                        weight={6}
                        opacity={isSatellite ? 0.65 : 0.45}
                    />
                )}

                <Marker position={currentPos} icon={vehicleIcon} />

                <RecenterMap position={currentPos} />
                <InternalMapControls isSatellite={isSatellite} setIsSatellite={setIsSatellite} />
            </MapContainer>

            {/* Bottom Glass Badge */}
            <div className="absolute bottom-8 left-8 z-[1000] animate-fade-in pointer-events-none" style={{ animationDelay: "0.4s" }}>
                <div className="backdrop-blur-xl bg-slate-900/90 border border-white/10 rounded-2xl px-5 py-3 shadow-2xl">
                    <div className="flex items-center gap-4 text-xs font-bold text-white uppercase tracking-widest">
                        <span className="flex items-center gap-2">
                            <span className="h-1.5 w-1.5 rounded-full bg-blue-400"></span>
                            Speed: 42 km/h
                        </span>
                        <span className="w-px h-3 bg-white/20"></span>
                        <span className="opacity-60">Heading: {rotation.toFixed(0)}° SV</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
