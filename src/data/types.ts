/** The shapes of the data contract (section 4). The fake source now, Supabase in phase 4. */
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
  members: Member[];
};

export type SearchKind = 'name' | 'disease';
export type SearchHit = { house_id: string; house_no: string | null; matched_names: string[] };

export type DataSource = {
  summary(): Promise<CommunitySummary>;
  household(houseId: string): Promise<Household>;
  searchPeople(q: string, kind: SearchKind): Promise<SearchHit[]>;
};
