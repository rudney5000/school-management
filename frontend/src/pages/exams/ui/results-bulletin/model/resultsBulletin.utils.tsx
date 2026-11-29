import { Medal, TrendingUp, TrendingDown } from 'lucide-react';

export function getRankIcon(rank?: number) {
  if (!rank) return null;
  if (rank === 1) return <Medal className="w-4 h-4 text-yellow-500" />;
  if (rank === 2) return <Medal className="w-4 h-4 text-gray-400" />;
  if (rank === 3) return <Medal className="w-4 h-4 text-amber-600" />;
  return null;
}

export function getTrendIcon(average: number, classAverage: number) {
  if (average > classAverage) return <TrendingUp className="w-4 h-4 text-green-600" />;
  if (average < classAverage) return <TrendingDown className="w-4 h-4 text-red-600" />;
  return null;
}
