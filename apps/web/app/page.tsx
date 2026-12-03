import { redirect } from 'next/navigation';
import { base } from '../lib/model.ts';

export default function Home() {
  redirect(base);
}
