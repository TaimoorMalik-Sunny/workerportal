import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      message: 'Use the login page for Keycloak hosted sign-in with PKCE.',
    },
    { status: 410 }
  );
}
