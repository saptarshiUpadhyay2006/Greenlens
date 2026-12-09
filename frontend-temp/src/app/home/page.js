'use client';

import { useUser } from '@clerk/nextjs';
import { UserButton } from '@clerk/nextjs';
import UserProfile from '../components/UserProfile';

export default function HomePage() {
  const { isLoaded, isSignedIn, user } = useUser();

  // Loading state
  
    return (
      <div className="min-h-[calc(100vh-4rem)] w-full">
       <UserProfile/>
      </div>
    );

}