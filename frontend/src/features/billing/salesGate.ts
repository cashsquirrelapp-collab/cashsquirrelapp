// The lock on new records (owner, 2027-01-02, shared/salesSystem.ts): from 11 Jan 2570 an account that has paid nothing opens
// and changes what it has, and every button that starts something new says so instead. App.tsx knows the account and sets the
// gate; a button asks it before opening its form. The server refuses the same (backend/src/services/licence.ts).
let refuse: () => boolean = () => false;
export const setSalesGate = (next: () => boolean) => { refuse = next; };
/** True when this account may not add anything new; the notice with the two ways to go on is then already open. */
export const addingRefused = (): boolean => refuse();
