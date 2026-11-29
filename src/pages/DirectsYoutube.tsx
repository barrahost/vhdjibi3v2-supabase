import YoutubeLiveStats from '../components/stats/YoutubeLiveStats';

/** Statistiques des directs YouTube, pour la direction du culte (Gestion des cultes) en plus des pasteurs et administrateurs. */
export default function DirectsYoutube() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Directs YouTube</h1>
        <p className="text-sm text-gray-500 mt-1">Audience des cultes diffusés en direct : vues, pic de spectateurs, durée moyenne de visionnage.</p>
      </div>
      <YoutubeLiveStats />
    </div>
  );
}
