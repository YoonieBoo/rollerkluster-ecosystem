import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { buildLeaderboard } from '@/lib/portal/leaderboard';

export type { LeaderboardEntry, LeaderboardResponse } from '@/lib/portal/leaderboard';

// Readiness Score for every creator, ranked. Any signed-in user may read it;
// it shows only what the creator directory already shows (name, university,
// categories, rank) plus the score.
export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  try {
    return NextResponse.json(await buildLeaderboard(caller.value.adminClient, caller.value.user.id));
  } catch (error) {
    console.error('LEADERBOARD LOAD FAILED', error);
    return NextResponse.json({ error: 'Could not load the leaderboard.' }, { status: 500 });
  }
}
