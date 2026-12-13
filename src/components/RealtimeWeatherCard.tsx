import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { ParsedTelemetry } from '../types/inverter';
import {
  CloudWeatherData,
  WeatherCityOption,
  fetchDeviceWeather,
  searchWeatherCities,
  setDeviceWeatherCity,
} from '../utils/inverterzoneApi';
import { InverterZoneAccountSession } from '../utils/inverterzoneAuth';

interface RealtimeWeatherCardProps {
  deviceId: string;
  pvInstalledWatts: number;
  telemetry: ParsedTelemetry | null;
  nowTimestamp: number;
  accountSession?: InverterZoneAccountSession | null;
}

function formatUnixClock(unixSeconds: number | null | undefined): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) return '—';
  const d = new Date(unixSeconds * 1000);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDaylightSpan(sunrise: number | null, sunset: number | null): string | null {
  if (!sunrise || !sunset || sunset <= sunrise) return null;
  const totalMins = Math.round((sunset - sunrise) / 60);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m daylight`;
}

function getWeatherIcon(condition: string, day: boolean) {
  const c = condition.toLowerCase();
  if (c.includes('thunder') || c.includes('storm')) {
    return <CloudLightning className="w-7 h-7 text-amber-500 dark:text-amber-400" />;
  }
  if (c.includes('rain') || c.includes('drizzle')) {
    return <CloudRain className="w-7 h-7 text-sky-500 dark:text-sky-400" />;
  }
  if (c.includes('mist') || c.includes('fog') || c.includes('haze') || c.includes('smoke') || c.includes('dust')) {
    return <CloudFog className="w-7 h-7 text-slate-500 dark:text-slate-300" />;
  }
  if (c.includes('cloud')) {
    return day ? (
      <CloudSun className="w-7 h-7 text-amber-500 dark:text-amber-300" />
    ) : (
      <Cloud className="w-7 h-7 text-slate-400 dark:text-slate-300" />
    );
  }
  return day ? (
    <Sun className="w-7 h-7 text-amber-500 dark:text-amber-400" />
  ) : (
    <Moon className="w-7 h-7 text-sky-500 dark:text-sky-300" />
  );
}

function getAqiSeverityTone(aqi: number | null): string {
  if (aqi == null) return 'text-slate-600 dark:text-slate-300';
  if (aqi <= 1) return 'text-emerald-600 dark:text-emerald-400';
  if (aqi <= 2) return 'text-lime-600 dark:text-lime-400';
  if (aqi <= 3) return 'text-amber-600 dark:text-amber-400';
  if (aqi <= 4) return 'text-orange-600 dark:text-orange-400';
  return 'text-rose-600 dark:text-rose-400';
}

export const RealtimeWeatherCard: React.FC<RealtimeWeatherCardProps> = ({
  deviceId,
  pvInstalledWatts,
  telemetry,
  nowTimestamp,
  accountSession = null,
}) => {
  const horizonGradId = useId();
  const [weather, setWeather] = useState<CloudWeatherData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [editingCity, setEditingCity] = useState<boolean>(false);
  const [cityQuery, setCityQuery] = useState<string>('');
  const [cityResults, setCityResults] = useState<WeatherCityOption[]>([]);
  const [searchingCities, setSearchingCities] = useState<boolean>(false);
  const [savingCity, setSavingCity] = useState<boolean>(false);
  const [cityNotice, setCityNotice] = useState<string | null>(null);

  const loadWeather = useCallback(
    async (silent = false) => {
      if (!deviceId) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchDeviceWeather(deviceId);
        if (res && res.city) {
          setWeather(res);
        } else {
          setWeather(res);
          if (!res) {
            setError('Weather telemetry not returned by cloud station.');
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach weather service');
      } finally {
        setLoading(false);
      }
    },
    [deviceId]
  );

  useEffect(() => {
    void loadWeather(false);
    const interval = window.setInterval(() => {
      void loadWeather(true);
    }, 180_000);
    return () => window.clearInterval(interval);
  }, [loadWeather]);

  const handleSearchCities = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityQuery.trim() || !accountSession?.token) return;
    setSearchingCities(true);
    setCityNotice(null);
    try {
      const matches = await searchWeatherCities(cityQuery, accountSession.token);
      setCityResults(matches);
      if (matches.length === 0) {
        setCityNotice(`No cities matched "${cityQuery.trim()}".`);
      }
    } catch (err) {
      setCityNotice(err instanceof Error ? err.message : 'City lookup failed');
    } finally {
      setSearchingCities(false);
    }
  };

  const handleSelectCity = async (option: WeatherCityOption) => {
    if (!accountSession?.token) return;
    setSavingCity(true);
    setCityNotice(null);
    try {
      const res = await setDeviceWeatherCity(
        accountSession.token,
        deviceId,
        option.id || option.name
      );
      if (res.accepted) {
        setEditingCity(false);
        setCityResults([]);
        setCityQuery('');
        setCityNotice(`Weather station updated to ${option.name}`);
        await loadWeather(false);
      } else {
        setCityNotice(res.msg);
      }
    } catch (err) {
      setCityNotice(err instanceof Error ? err.message : 'Could not switch city');
    } finally {
      setSavingCity(false);
    }
  };

  /* Solar horizon curve calculations derived purely from real sunrise/sunset Unix timestamps */
  const horizonState = useMemo(() => {
    if (!weather?.sunrise || !weather?.sunset || weather.sunset <= weather.sunrise) {
      return null;
    }
    const nowSec = Math.floor(nowTimestamp / 1000);
    const span = weather.sunset - weather.sunrise;
    const rawProgress = (nowSec - weather.sunrise) / span;
    const clampedProgress = Math.max(0, Math.min(1, rawProgress));
    const isDayWindow = weather.day && rawProgress >= 0 && rawProgress <= 1;

    // Parametric position along quadratic Bezier from (16, 62) -> control (130, 8) -> (244, 62)
    const t = isDayWindow ? clampedProgress : rawProgress < 0 ? 0 : 1;
    const p0 = { x: 16, y: 62 };
    const p1 = { x: 130, y: 8 };
    const p2 = { x: 244, y: 62 };
    const oneMinusT = 1 - t;
    const sunX =
      oneMinusT * oneMinusT * p0.x + 2 * oneMinusT * t * p1.x + t * t * p2.x;
    const sunY =
      oneMinusT * oneMinusT * p0.y + 2 * oneMinusT * t * p1.y + t * t * p2.y;

    return {
      sunX,
      sunY,
      progressPct: Math.round(clampedProgress * 100),
      isDayWindow,
      sunriseStr: formatUnixClock(weather.sunrise),
      sunsetStr: formatUnixClock(weather.sunset),
      daylightStr: formatDaylightSpan(weather.sunrise, weather.sunset),
    };
  }, [weather, nowTimestamp]);

  const skyClarityPct =
    weather?.cloudsPct != null ? Math.max(0, Math.min(100, 100 - weather.cloudsPct)) : null;
  const pvUtilizationPct =
    telemetry && pvInstalledWatts > 0
      ? Math.min(100, Math.round((telemetry.solarWatts / pvInstalledWatts) * 100))
      : null;
  const thermalDeltaC =
    telemetry && weather ? Math.round(telemetry.mpptTemperature - weather.tempC) : null;

  return (
    <section
      aria-label="Realtime Site Weather and Solar Horizon"
      className="rounded-2xl bg-white dark:bg-[#171E26] border border-slate-200 dark:border-slate-800/80 overflow-hidden"
    >
      {/* Top Atmospheric Header */}
      <div
        className={`px-5 pt-5 pb-4 border-b border-slate-200/80 dark:border-slate-800/80 ${
          weather?.day
            ? 'bg-gradient-to-br from-sky-50/80 via-white to-amber-50/40 dark:from-[#1B2532] dark:via-[#171E26] dark:to-[#1E2320]'
            : 'bg-gradient-to-br from-slate-100/80 via-white to-slate-50 dark:from-[#131922] dark:via-[#171E26] dark:to-[#171D28]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Site Weather &amp; Solar Horizon
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {weather?.city ? (
                <>
                  <span>
                    {weather.city}
                    {weather.country ? `, ${weather.country}` : ''}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span>{weather.label}</span>
                  {weather.observedAt ? (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        Observed {formatUnixClock(weather.observedAt)}
                      </span>
                    </>
                  ) : null}
                </>
              ) : (
                'Live local atmospheric conditions'
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {accountSession && (
              <button
                type="button"
                onClick={() => {
                  setEditingCity((prev) => !prev);
                  setCityNotice(null);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{editingCity ? 'Close' : 'Change City'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadWeather(false)}
              disabled={loading}
              aria-label="Refresh weather data"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/80 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Optional City Switcher for Signed-In Account */}
        {editingCity && accountSession && (
          <div className="mt-3.5 pt-3.5 border-t border-slate-200/80 dark:border-slate-700/70 space-y-2.5 text-xs">
            <form onSubmit={handleSearchCities} className="flex gap-2">
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Search city (e.g. Sargodha, Lahore, Dubai)"
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#11171F] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={searchingCities || !cityQuery.trim()}
                className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{searchingCities ? 'Finding' : 'Find'}</span>
              </button>
            </form>

            {cityResults.length > 0 && (
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-xl bg-white dark:bg-[#11171F] border border-slate-200 dark:border-slate-800">
                {cityResults.map((opt) => (
                  <button
                    key={`${opt.id}-${opt.name}`}
                    type="button"
                    disabled={savingCity}
                    onClick={() => void handleSelectCity(opt)}
                    className="w-full min-h-[40px] text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    <span className="font-medium truncate">
                      {opt.name}
                      {opt.country ? `, ${opt.country}` : ''}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                      Use Station
                    </span>
                  </button>
                ))}
              </div>
            )}

            {cityNotice && (
              <p className="text-slate-600 dark:text-slate-300">{cityNotice}</p>
            )}
          </div>
        )}

        {/* Primary Weather Hero Readout + Solar Horizon Arc */}
        {loading && !weather ? (
          <div className="mt-4 space-y-3 animate-pulse">
            <div className="flex items-center justify-between">
              <div className="h-10 w-32 rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="h-14 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ) : weather && weather.city ? (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            {/* Temperature + Condition Readout */}
            <div className="sm:col-span-6 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 flex items-center justify-center shrink-0">
                {getWeatherIcon(weather.condition, weather.day)}
              </div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tracking-tight font-mono tabular-nums text-slate-900 dark:text-white">
                    {Math.round(weather.tempC)}°C
                  </span>
                  {weather.feelsLikeC != null && (
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Feels {Math.round(weather.feelsLikeC)}°C
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {weather.day ? 'Daylight Cycle' : 'Night Phase'}
                  {weather.source ? ` · ${weather.source}` : ''}
                </p>
              </div>
            </div>

            {/* Interactive SVG Solar Horizon Arc */}
            {horizonState && (
              <div className="sm:col-span-6">
                <svg
                  viewBox="0 0 260 80"
                  className="w-full h-[76px] overflow-visible"
                  role="img"
                  aria-label={`Sunrise ${horizonState.sunriseStr}, Sunset ${horizonState.sunsetStr}`}
                >
                  <defs>
                    <linearGradient id={horizonGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.45" />
                      <stop offset="50%" stopColor="#FBBF24" stopOpacity="0.95" />
                      <stop offset="100%" stopColor="#EA580C" stopOpacity="0.45" />
                    </linearGradient>
                  </defs>

                  {/* Horizon baseline */}
                  <line
                    x1="10"
                    y1="62"
                    x2="250"
                    y2="62"
                    stroke="currentColor"
                    className="text-slate-300 dark:text-slate-700"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />

                  {/* Solar arc path */}
                  <path
                    d="M 16 62 Q 130 8 244 62"
                    fill="none"
                    stroke={`url(#${horizonGradId})`}
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    opacity={horizonState.isDayWindow ? 1 : 0.45}
                  />

                  {/* Sunrise & Sunset anchor markers */}
                  <circle cx="16" cy="62" r="3" fill="#F59E0B" />
                  <circle cx="244" cy="62" r="3" fill="#EA580C" />

                  {/* Live Sun or Night indicator */}
                  {horizonState.isDayWindow ? (
                    <g>
                      <circle
                        cx={horizonState.sunX}
                        cy={horizonState.sunY}
                        r="8"
                        fill="#FBBF24"
                        opacity="0.22"
                      />
                      <circle
                        cx={horizonState.sunX}
                        cy={horizonState.sunY}
                        r="4.5"
                        fill="#F59E0B"
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                      />
                    </g>
                  ) : (
                    <text
                      x="130"
                      y="38"
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                    >
                      Sun below horizon
                    </text>
                  )}

                  {/* Time Labels */}
                  <text
                    x="16"
                    y="76"
                    textAnchor="start"
                    className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
                  >
                    {horizonState.sunriseStr}
                  </text>
                  {horizonState.daylightStr && (
                    <text
                      x="130"
                      y="76"
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono tabular-nums"
                    >
                      {horizonState.daylightStr}
                    </text>
                  )}
                  <text
                    x="244"
                    y="76"
                    textAnchor="end"
                    className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
                  >
                    {horizonState.sunsetStr}
                  </text>
                </svg>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 py-4 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-3">
            <span>{error || weather?.reason || 'Live weather is currently unavailable for this device.'}</span>
            <button
              type="button"
              onClick={() => void loadWeather(false)}
              className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Body: Sky Clarity + Live PV Coupling & Atmospheric Telemetry Table */}
      {weather && weather.city && (
        <div className="p-5 space-y-4">
          {/* Clear Sky vs Live PV Generation Strip */}
          {skyClarityPct != null && (
            <div>
              <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Sky Clarity vs. Array Output
                </span>
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {skyClarityPct}% clear sky
                  {telemetry
                    ? ` · ${telemetry.solarWatts} W PV${
                        pvUtilizationPct != null ? ` (${pvUtilizationPct}%)` : ''
                      }`
                    : ''}
                </span>
              </div>
              <svg
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden block"
                role="img"
                aria-label={`Clear sky ${skyClarityPct} percent, cloud cover ${weather.cloudsPct ?? 0} percent`}
              >
                <rect x="0" y="0" width={skyClarityPct} height="4" fill="#FBBF24" />
                {weather.cloudsPct != null && weather.cloudsPct > 0 && (
                  <rect
                    x={skyClarityPct}
                    y="0"
                    width={weather.cloudsPct}
                    height="4"
                    className="fill-slate-400/70 dark:fill-slate-600"
                  />
                )}
              </svg>
            </div>
          )}

          {/* Hairline-Divided Atmospheric Metrics List (Zero nested boxes) */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
            <div className="py-2.5 first:pt-0 flex items-center justify-between gap-4">
              <span className="text-slate-600 dark:text-slate-400">Cloud Cover</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {weather.cloudsPct != null ? `${weather.cloudsPct}%` : '—'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-slate-600 dark:text-slate-400">Wind Cooling</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {weather.windKmh != null ? `${weather.windKmh} km/h` : '—'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-slate-600 dark:text-slate-400">Relative Humidity</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {weather.humidity != null ? `${weather.humidity}%` : '—'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-slate-600 dark:text-slate-400">Visibility</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {weather.visibilityKm != null ? `${weather.visibilityKm} km` : '—'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-slate-600 dark:text-slate-400">Air Quality (AQI)</span>
              <span
                className={`font-mono tabular-nums font-semibold text-right ${getAqiSeverityTone(
                  weather.aqi
                )}`}
              >
                {weather.aqiLabel || (weather.aqi != null ? `Index ${weather.aqi}` : '—')}
                {weather.pm25 != null ? ` · PM2.5 ${weather.pm25} µg/m³` : ''}
              </span>
            </div>

            {telemetry && (
              <div className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-600 dark:text-slate-400">MPPT vs. Ambient Temp</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 text-right">
                  {telemetry.mpptTemperature}°C vs {Math.round(weather.tempC)}°C
                  {thermalDeltaC != null
                    ? ` (${thermalDeltaC >= 0 ? `+${thermalDeltaC}` : thermalDeltaC}°C)`
                    : ''}
                </span>
              </div>
            )}

            <div className="py-2.5 last:pb-0 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-3 font-mono tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Sunrise className="w-3.5 h-3.5 text-amber-500" />
                  {formatUnixClock(weather.sunrise)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Sunset className="w-3.5 h-3.5 text-orange-500" />
                  {formatUnixClock(weather.sunset)}
                </span>
              </span>
              <span className="truncate">{weather.attribution || 'OpenWeather'}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
