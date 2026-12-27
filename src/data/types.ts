/** The shapes of the data contract (section 4), for the made-up data and for Supabase alike. */
export type CommunitySummary = {
  total: number;
  children: number; // 0-14
  working: number; // 15-59
  elderly: number; // 60 and over
  unknown_age: number; // the four add up to total
};

export type Member = {
  id: string;
  seq: number;
  full_name: string;
  sex: 'male' | 'female' | null;
  age: number | null;
  birth_year: number | null;
  chronic_disease: string | null;
  disability: string | null;
};

export type Household = {
  house_id: string;
  household_id: string | null; // null = no data yet
  house_no: string | null;
  house_type: string | null;
  version: number | null;
  updated_at: string | null;
  updated_by_name: string | null;
  /** Every house of this household, sorted. Empty = no data yet. */
  shared_house_ids: string[];
  members: Member[];
};

export type RemoveReason = 'moved' | 'died' | 'mistake';

export type MemberInput = {
  id: string | null; // null = a new person
  full_name: string;
  sex: 'male' | 'female';
  /** false = the stored age and birth year stay as they are. */
  age_changed: boolean;
  age: number | null;
  birth_year: number | null; // ค.ศ.
  chronic_disease: string | null;
  disability: string | null;
};

export type SaveInput = {
  house_id: string;
  version: number | null; // the version that was opened; null = it had no household
  house_type: string;
  members: MemberInput[]; // in display order
  removed: { id: string; reason: RemoveReason }[];
  new_no: string | null; // only when a number is being given
  share: boolean | null; // null until the number is known to be used
};

export type NumberUse = { used: boolean; can_share: boolean };

/** Writing. The database checks everything again. */
export type Editing = {
  save(input: SaveInput): Promise<Household>;
  checkHouseNo(houseId: string, no: string, hasMembers: boolean): Promise<NumberUse>;
  houseTypes(): Promise<string[]>;
};

/** A person taken out of a household, who can be put back. */
export type RemovedMember = { id: string; full_name: string; reason: RemoveReason };

/** What the admin's buttons need to know about one house. */
export type AdminHouse = {
  house_id: string;
  version: number | null;
  added_no: string | null; // only a number given from the page can be changed there
  removed: RemovedMember[];
  split_houses: { house_id: string; house_no: string }[]; // houses that can leave this household
};

export type ExportRow = {
  house_no: string | null;
  house_type: string | null;
  seq: number;
  full_name: string;
  sex: 'male' | 'female' | null;
  age: number | null;
  chronic_disease: string | null;
  disability: string | null;
};

/** For the admin only. The database checks the role itself. */
export type Admin = {
  adminHouse(houseId: string): Promise<AdminHouse>;
  restore(houseId: string, version: number | null, memberId: string): Promise<Household>;
  /** null takes the number away. */
  changeNumber(houseId: string, version: number | null, no: string | null, confirmUsed: boolean): Promise<Household>;
  split(houseId: string, version: number | null, leavingHouseId: string, memberIds: string[]): Promise<Household>;
  exportRows(): Promise<ExportRow[]>;
};

export type SearchKind = 'name' | 'disease';
export type SearchHit = { house_id: string; house_no: string | null; matched_names: string[] };

export type MyProfile = { display_name: string; role: 'admin' | 'staff' };
export type HouseNumber = { house_id: string; house_no: string };

export type DataSource = {
  /** The data is made up, and the page says so. */
  fake: boolean;
  summary(): Promise<CommunitySummary>;
  household(houseId: string): Promise<Household>;
  searchPeople(q: string, kind: SearchKind): Promise<SearchHit[]>;
};

/** The data and the login that opens it. */
export type Backend = DataSource & Editing & Admin & {
  houseNumbers(): Promise<HouseNumber[]>;
  /** null = not logged in. */
  profile(): Promise<MyProfile | null>;
  signIn(username: string, password: string): Promise<MyProfile>;
  signOut(): Promise<void>;
  /** The session ended, by the button or by itself. */
  onSignedOut(fn: (accountClosed: boolean) => void): void;
};
