import type { AdmissionCutModel } from "@/lib/admission-cut-model";

export type UserRole = "student" | "teacher";

export type TeacherRole = "homeroom" | "admin";

export type SupportLevel = "상향" | "소신" | "적정" | "하향";

/** 전형 유형: 자유 텍스트 (빠른 선택 버튼 + "직접입력"으로 임의 문자열 허용) */
export type ApplicationCategory = string;

export type ApplicationStatus =
  | "지원예정"
  | "원서접수"
  | "1차합격"
  | "최종합격"
  | "예비번호"
  | "불합격";

export type SelectionMode = "single" | "multi";

/** 앱 머리글에서 고르는 모집시기. 원서·대입정보·합격률계산기가 이 값에 따라 나뉜다. */
export type AdmissionMode = "수시" | "정시";

/** 정시 모집군. 수시 카드는 null이다. */
export type RecruitmentGroup = "가군" | "나군" | "다군" | "군 구분 없음";

export type FavoriteCategory = "weekday" | "weekend";

export type Roster = {
  archived_at?: string | null;
  student_id: string;
  name: string;
  grade: number;
  class_no: number;
  /** 이 학생의 원서 카드 목록에서 지망 순위를 드래그 순서로 자동 계산할지(켜짐, 기본값)
   *  각 카드마다 직접 텍스트로 입력할지(꺼짐)를 결정한다. */
  rank_auto_assign: boolean;
  /** 합격자 조회용 생년월일(YYMMDD). 교사 화면에서만 보인다. */
  birth_date?: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  role: UserRole;
  student_id: string | null;
  name: string | null;
  theme_color: string | null;
  font_family: string | null;
  /** 폰트 종류와 별개로 글자 크기만 조절하는 5단계(-2~+2, 0=보통) 값. */
  font_size_level: number;
  /** 폰트 종류와 별개로 글자 굵기(font-bold)만 조절하는 3단계(-1~+1, 0=보통) 값. */
  font_weight_level: number;
  teacher_role: TeacherRole | null;
  grade: number | null;
  class_no: number | null;
  dual_admin: boolean;
  admin_mode_enabled: boolean;
  /** "합격 확률 추정" 기능의 유의사항에 동의한 시각(null이면 아직 동의 전 — 기능 사용 전
   * 반드시 유의사항을 끝까지 읽고 동의해야 한다). */
  admission_probability_consent_at: string | null;
  created_at: string;
};

export type CanceledNote = {
  id: string; student_id: string; grade: number; class_no: number; date: string; memo: string;
};

export type CounselingSlot = {
  outcome: "completed" | "absent" | null;
  revision?: number;
  id: string;
  date: string;
  /** 시간 슬롯이면 둘 다 값이 있고, "예비" 라벨 슬롯이면 둘 다 null(대신 label 사용). */
  start_time: string | null;
  end_time: string | null;
  /** 정해진 시각이 없는 슬롯의 이름(예: "예비1"). 시간 슬롯이면 null. */
  label: string | null;
  is_booked: boolean;
  student_id: string | null;
  student_name: string | null;
  booked_at: string | null;
  memo: string | null;
  grade: number;
  class_no: number;
  created_at: string;
};

export type StudentCounselingSlot = Pick<
  CounselingSlot, "id" | "date" | "start_time" | "end_time" | "label" | "is_booked"
> & { is_mine: boolean };

export type SlotFavorite = {
  id: string;
  category: FavoriteCategory;
  start_time: string;
  end_time: string;
  grade: number;
  class_no: number;
  created_at: string;
};

export type WonseoCard = {
  id: string;
  student_id: string;
  admission_period: AdmissionMode;
  recruitment_group: RecruitmentGroup | null;
  rank: string | null;
  level: SupportLevel;
  status: ApplicationStatus;
  university: string | null;
  department: string | null;
  enrollment: number | null;
  category: ApplicationCategory;
  sub_category: string | null;
  selection_mode: SelectionMode;
  stage_single: string | null;
  stage_1: string | null;
  stage_2: string | null;
  calculated_grade: string | null;
  min_standard: string | null;
  memo: string | null;
  recent_results: RecentResultYear[];
  sort_order: number;
  /** 실제로 원서를 접수한 카드인지(별표). true인 카드만 "접수한 원서" 화면에 모아 보여준다. */
  is_submitted: boolean;
  /** 접수 후 발급된 수험번호. "접수한 원서" 화면에서만 입력한다. */
  application_number: string | null;
  /** "접수한 원서" 화면에서 자유롭게 추가하는 일정(논술/면접/실기, 1차 발표 등). */
  schedule_events: ScheduleEvent[];
  /** "접수한 원서" 화면 전용 정렬 순서. sort_order(접수 전 화면)와 완전히 분리되어 있어,
   * 한쪽 화면에서 드래그로 순서를 바꿔도 다른 화면의 카드 순서에 영향을 주지 않는다. */
  submitted_sort_order: number;
  /** 학생이 만든 그룹(wonseo_card_groups). null이면 미분류. */
  group_id: string | null;
  /** 발표 결과 단계별 기록(src/lib/wonseo-result.ts). null은 아직 발표 전. */
  stage1_result: StageResult | null;
  first_result: FirstResult | null;
  waitlist_number: number | null;
  waitlist_progress: string | null;
  waitlist_final: StageResult | null;
  /** 최초 발표 불합격이 수능최저 미충족 때문인지. 최초 발표가 불합격일 때만 true. */
  min_standard_failed: boolean;
  /** 합격한 원서 중 등록한 곳. 학생당 1장(DB 트리거가 다른 카드의 표시를 푼다). */
  enrolled: boolean;
  created_at: string;
  updated_at: string;
};

export type StageResult = "합격" | "불합격";
export type FirstResult = "합격" | "예비" | "불합격";

export type Forecast = {
  owner_id: string; source_id: string; student_id: string;
  university: string; department: string; admission_type: string;
  probability: number; inputs: import("./admission-probability-estimator").EstimatorInput;
  model_date: string; saved_at: string; grade_source: string; retrospective: boolean;
};
export type ForecastLink = { owner_id: string; source_id: string; result_id: string };

/** 학교 합불은 지원 연도 기준. 학번은 관리자 분석에서만 조회한다. */
export type SchoolAdmissionResult = {
  school_id: string | null;
  category: string | null;
  main_type: string | null;
  converted_grade: number | null;
  registration: string | null;
  confirmed: boolean | null;
  id: string;
  result_year: number;
  region: string | null;
  university: string;
  admission_type: string | null;
  track: string | null;
  department: string;
  enrollment: number | null;
  /** 합격 / 충원합격 / 불합격 */
  final_stage: string | null;
  fail_reason: string | null;
  waitlist_rank: number | null;
  gpa: number | null;
  uploaded_at: string;
  created_at: string;
};

/** 관리자 학년 현황(테스트)의 수능최저 판정용 학생별 최근 모의고사 등급. */
export type StudentMockGrades = {
  student_id: string;
  korean: number | null;
  math: number | null;
  math_subject: "확통" | "미적" | "기하";
  english: number | null;
  inquiry1: number | null;
  inquiry2: number | null;
  inquiry_type: "사" | "과";
  history: number | null;
  updated_at: string;
};

/** 학생 한 명의 수능 성적표. 빈 칸은 null. */
export type StudentCsatScores = {
  student_id: string;
  korean_subject: string | null;
  korean_standard: number | null;
  korean_percentile: number | null;
  korean_grade: number | null;
  math_subject: string | null;
  math_standard: number | null;
  math_percentile: number | null;
  math_grade: number | null;
  english_grade: number | null;
  history_grade: number | null;
  inquiry1_subject: string | null;
  inquiry1_standard: number | null;
  inquiry1_percentile: number | null;
  inquiry1_grade: number | null;
  inquiry2_subject: string | null;
  inquiry2_standard: number | null;
  inquiry2_percentile: number | null;
  inquiry2_grade: number | null;
  second_language_subject: string | null;
  second_language_grade: number | null;
  updated_at: string;
};

/** admin_wonseo_overview() 한 줄: 학생 한 명 × 카드 한 장(카드가 없으면 card_id null). */
export type AdminWonseoOverviewRow = {
  student_id: string;
  student_name: string;
  grade: number;
  class_no: number;
  card_id: string | null;
  university: string | null;
  department: string | null;
  category: string | null;
  level: SupportLevel | null;
  status: ApplicationStatus | null;
  is_submitted: boolean | null;
  calculated_grade: string | null;
  recent_results: RecentResultYear[] | null;
  min_standard: string | null;
};

/** 학생이 직접 만드는 원서 카드 그룹. is_ranked가 켜진 그룹의 카드만 N지망 번호를 받는다. */
export type WonseoCardGroup = {
  id: string;
  student_id: string;
  name: string;
  sort_order: number;
  is_ranked: boolean;
  created_at: string;
};

/** schedule_events 배열의 한 항목. id는 배열 안 위치(순서)가 바뀌거나 다른 항목이
 * 삭제돼도 이 항목을 계속 같은 것으로 알아볼 수 있게 하는 고정 키다 — 캘린더에
 * "추가됨" 상태를 이 id로 연결해 두므로, 순서가 밀려도 서로 엉키지 않는다. */
export type ScheduleEvent = {
  id: string;
  label: string;
  /** "YYYY-MM-DD" 또는 미정이면 빈 문자열. */
  date: string;
};

/** admission_probability_saves.input 스냅샷. 계산기 입력 폼과 같은 모양이라 저장한 걸
 * 그대로 폼에 다시 채울 수 있다. */
export type AdmissionProbabilitySaveInput = {
  userScore: string;
  targetQuota: string;
  expectedCompetition: string;
  c50: [string, string, string];
  c70: [string, string, string];
  quota: [string, string, string];
  turnover: [string, string, string];
  applicants: [string, string, string];
};

/** "합격 가능성 추정" 계산 결과 저장 한 건. 목록에서 다시 계산하지 않고 바로 보여줄 수
 * 있도록 계산 시점의 결과 요약(prob 등)도 함께 스냅샷으로 들고 있다. */
export type AdmissionProbabilitySave = {
  id: string;
  student_id: string;
  university: string;
  department: string | null;
  admission_type: string | null;
  input: AdmissionProbabilitySaveInput;
  prob: number;
  prob_low: number;
  prob_high: number;
  p50_predicted: number;
  p70_predicted: number;
  created_by: string;
  created_at: string;
};

/** "대입 정보 > 경쟁률 조회"에서 찾아본 작년 경쟁률 저장 한 건. 계산이 아니라 조회라서
 * 결과 스냅샷 없이 대학/학과/전형만 들고 있고, 다시 열어 보면 그 값으로 다시 조회한다. */
export type AdmissionCompetitionSave = {
  id: string;
  student_id: string;
  university: string;
  department: string | null;
  admission_type: string | null;
  created_by: string;
  created_at: string;
};

/** 최근 입결 표의 한 연도 열. 모든 값은 대학마다 표기 형식이 달라 자유 텍스트로 둔다. */
export type RecentResultYear = {
  year: string;
  enrollment: string;
  competitionRate: string;
  fillCount: string;
  cut50: string;
  cut70: string;
  myPosition: string;
  /** 정시 입결의 그해 모집군. 해마다 군이 바뀔 수 있어 연도별로 적는다. */
  group?: string;
};

export type WonseoImage = {
  id: string;
  card_id: string;
  student_id: string;
  storage_path: string;
  created_at: string;
};

export type AppSettings = {
  key: string;
  value: Record<string, unknown>;
};

/**
 * "대학어디가" 형식 엑셀의 대학자료 시트를 그대로 저장한 입결 데이터.
 * 매년 전체관리자가 새 파일을 올리면 통째로 교체된다.
 */
export type AdmissionCutoff = {
  id: string;
  region: string | null;
  university: string;
  year: number;
  admission_period: string | null;
  track: string | null;
  admission_type: string | null;
  department: string;
  humanities_science: string | null;
  enrollment: string | null;
  competition_rate: string | null;
  additional_pass: string | null;
  converted_50: string | null;
  converted_70: string | null;
  source: string | null;
  original_university: string | null;
  original_department: string | null;
  original_admission_type: string | null;
  recruitment_group: string | null;
  max_score: string | null;
  grade_50: string | null;
  grade_70: string | null;
  korean: string | null;
  math: string | null;
  inquiry: string | null;
  average: string | null;
  english: string | null;
  total_applicants: string | null;
  passers: string | null;
  actual_competition_rate: string | null;
  admission_department: string | null;
  sub_category: string | null;
  created_at: string;
};

/** 합격 가능성 계산기가 빠르게 읽는 사전 계산 자료. 원본 입결의 필요한 숫자만 담는다. */
export type AdmissionCutModelRow = Omit<AdmissionCutModel, "competitionCorrection"> & {
  id: "current";
  competition_correction: AdmissionCutModel["competitionCorrection"];
  source_row_count: number;
  source_years: number[];
  built_at: string;
};

/**
 * 학년도·모집시기별 모집요강. 데이터 관리의 표준 양식으로 등록한다.
 * 2027학년도 수시 최초 자료는 이투스 "전형데이터"(93열)에서 왔고 그 원본 열이 raw에 있다.
 * 표준 양식으로 올린 행의 raw는 빈 객체다.
 */
export type AdmissionOffering = {
  id: string;
  year: number;
  admission_period: string;
  recruitment_group: string | null;
  offering_code: string;
  university: string;
  department: string;
  admission_type: string;
  admission_type_group: string | null;
  track: string;
  plan_kind: string | null;
  field: string | null;
  field_detail: string | null;
  enrollment: number | null;
  selection_model: string;
  method_text: string | null;
  method_academic_quant: number | null;
  method_academic_qual: number | null;
  method_interview: number | null;
  method_essay: number | null;
  method_practical: number | null;
  method_document: number | null;
  method_stage1_score: number | null;
  method_etc: number | null;
  min_standard_applied: string | null;
  min_standard_text: string | null;
  /** 수시 이월을 반영한 최종 모집인원(정시). enrollment는 모집요강에 공고된 인원이다. */
  final_enrollment: number | null;
  method_csat: number | null;
  csat_text: string | null;
  eligibility: string | null;
  source: string | null;
  /** 자료 기준일(공고·정정일), YYYY-MM-DD */
  source_date: string | null;
  original_university: string | null;
  original_department: string | null;
  original_admission_type: string | null;
  raw: Record<string, unknown>;
  uploaded_at: string;
  created_at: string;
};

export type CalendarEventType = "wonseo_schedule" | "personal" | "class" | "grade";

/**
 * 입시 일정 캘린더 이벤트. wonseo_schedule은 "접수한 원서" 카드에 등록해 둔 일정(schedule_events)
 * 중 캘린더에 추가한 건을 title/date/kind로 스냅샷 저장한다 — 카드 하나에 여러 건이 있을 수 있다.
 */
export type CalendarEvent = {
  kept_source_date: string | null;
  kept_source_title: string | null;
  id: string;
  type: CalendarEventType;
  title: string | null;
  date: string | null;
  /** wonseo_schedule 전용: schedule_events 항목의 고유 ID. */
  kind: string | null;
  color: string;
  student_id: string | null;
  grade: number | null;
  class_no: number | null;
  wonseo_card_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type NoRelationships = { Relationships: [] };

export type Database = {
  public: {
    Tables: {
      roster: {
        Row: Roster;
        Insert: Pick<Roster, "student_id" | "name"> & Partial<Pick<Roster, "created_at">>;
        Update: Partial<Omit<Roster, "grade" | "class_no">>;
      } & NoRelationships;
      profiles: {
        Row: Profile;
        Insert: Pick<Profile, "id" | "role"> &
          Partial<
            Pick<
              Profile,
              | "student_id"
              | "name"
              | "theme_color"
              | "font_family"
              | "font_size_level"
              | "font_weight_level"
              | "teacher_role"
              | "dual_admin"
              | "admin_mode_enabled"
              | "grade"
              | "class_no"
              | "created_at"
            >
          >;
        Update: Partial<Profile>;
      } & NoRelationships;
      canceled_counseling_notes: {
        Row: CanceledNote;
        Insert: never;
        Update: never;
      } & NoRelationships;
      counseling_slots: {
        Row: CounselingSlot;
        Insert: Pick<CounselingSlot, "date" | "grade" | "class_no"> &
          Partial<
            Pick<
              CounselingSlot,
              | "id"
              | "start_time"
              | "end_time"
              | "label"
              | "is_booked"
              | "student_id"
              | "student_name"
              | "booked_at"
              | "memo"
              | "created_at"
            >
          >;
        Update: Partial<CounselingSlot>;
      } & NoRelationships;
      slot_favorites: {
        Row: SlotFavorite;
        Insert: Pick<SlotFavorite, "category" | "start_time" | "end_time" | "grade" | "class_no"> &
          Partial<Pick<SlotFavorite, "id" | "created_at">>;
        Update: Partial<SlotFavorite>;
      } & NoRelationships;
      wonseo_cards: {
        Row: WonseoCard;
        Insert: Pick<WonseoCard, "student_id" | "university"> &
          Partial<Omit<WonseoCard, "student_id" | "university" | "id">> & { id?: string };
        Update: Partial<WonseoCard>;
      } & NoRelationships;
      wonseo_card_groups: {
        Row: WonseoCardGroup;
        Insert: Pick<WonseoCardGroup, "student_id" | "name"> &
          Partial<Pick<WonseoCardGroup, "id" | "sort_order" | "is_ranked" | "created_at">>;
        Update: Partial<WonseoCardGroup>;
      } & NoRelationships;
      student_mock_grades: {
        Row: StudentMockGrades;
        Insert: Omit<StudentMockGrades, "updated_at"> & Partial<Pick<StudentMockGrades, "updated_at">>;
        Update: Partial<StudentMockGrades>;
      } & NoRelationships;
      student_csat_scores: {
        Row: StudentCsatScores;
        Insert: Pick<StudentCsatScores, "student_id"> & Partial<StudentCsatScores>;
        Update: Partial<StudentCsatScores>;
      } & NoRelationships;
      forecast_2027: {
        Row: Forecast;
        Insert: Omit<Forecast, "owner_id" | "saved_at">;
        Update: never;
      } & NoRelationships;
      forecast_links: {
        Row: ForecastLink;
        Insert: Omit<ForecastLink, "owner_id">;
        Update: never;
      } & NoRelationships;
      school_admission_results: {
        Row: SchoolAdmissionResult;
        Insert: Omit<SchoolAdmissionResult, "id" | "created_at">;
        Update: Partial<SchoolAdmissionResult>;
      } & NoRelationships;
      wonseo_images: {
        Row: WonseoImage;
        Insert: Pick<WonseoImage, "card_id" | "student_id" | "storage_path"> &
          Partial<Pick<WonseoImage, "id" | "created_at">>;
        Update: Partial<WonseoImage>;
      } & NoRelationships;
      app_settings: {
        Row: AppSettings;
        Insert: AppSettings;
        Update: Partial<AppSettings>;
      } & NoRelationships;
      calendar_events: {
        Row: CalendarEvent;
        Insert: Pick<CalendarEvent, "type" | "color" | "created_by"> &
          Partial<Omit<CalendarEvent, "type" | "color" | "created_by" | "id">> & { id?: string };
        Update: Partial<CalendarEvent>;
      } & NoRelationships;
      admission_cutoffs: {
        Row: AdmissionCutoff;
        Insert: Pick<AdmissionCutoff, "university" | "year" | "department"> &
          Partial<Omit<AdmissionCutoff, "university" | "year" | "department" | "id">> & { id?: string };
        Update: Partial<AdmissionCutoff>;
      } & NoRelationships;
      admission_cut_models: {
        Row: AdmissionCutModelRow;
        Insert: AdmissionCutModelRow;
        Update: Partial<AdmissionCutModelRow>;
      } & NoRelationships;
      data_import_chunks: {
        Row: { dataset: string; batch_id: string; actor: string; part: number; rows: unknown[]; created_at: string };
        Insert: Omit<Database["public"]["Tables"]["data_import_chunks"]["Row"], "created_at">;
        Update: never;
      } & NoRelationships;
      data_import_history: {
        Row: { id: string; dataset: string; year: number; period: string; filename: string; added_count: number; previous_count: number; merged: boolean; applied_at: string; restored_at: string | null };
        Insert: never;
        Update: never;
      } & NoRelationships;
      data_import_state: {
        Row: { dataset: string; revision: string };
        Insert: never;
        Update: never;
      } & NoRelationships;
      admission_offerings: {
        Row: AdmissionOffering;
        Insert: Omit<AdmissionOffering, "id" | "created_at">;
        Update: Partial<AdmissionOffering>;
      } & NoRelationships;
      admission_probability_saves: {
        Row: AdmissionProbabilitySave;
        Insert: Pick<
          AdmissionProbabilitySave,
          "student_id" | "university" | "input" | "prob" | "prob_low" | "prob_high" | "p50_predicted" | "p70_predicted" | "created_by"
        > &
          Partial<Pick<AdmissionProbabilitySave, "id" | "department" | "admission_type" | "created_at">>;
        Update: Partial<AdmissionProbabilitySave>;
      } & NoRelationships;
      admission_competition_saves: {
        Row: AdmissionCompetitionSave;
        Insert: Pick<AdmissionCompetitionSave, "student_id" | "university" | "created_by"> &
          Partial<Pick<AdmissionCompetitionSave, "id" | "department" | "admission_type" | "created_at">>;
        Update: Partial<AdmissionCompetitionSave>;
      } & NoRelationships;
    };
    Views: Record<string, never>;
    Functions: {
      analysis_results: { Args: { support_year: number }; Returns: SchoolAdmissionResult[] };
      review_calendar_change: {
        Args: { event_id: string; expected_stamp: string; source_date: string; source_title: string; apply_change: boolean };
        Returns: undefined;
      };
      delete_checked_slots: {
        Args: { items: { id: string; revision: number; day: string }[] };
        Returns: undefined;
      };
      archive_list: {
        Args: { sid: string | null; period: string | null; gr: number | null; cl: number | null };
        Returns: { item_id: string; label: string; stamp: string }[];
      };
      archive_change: {
        Args: { sid: string; cid: string | null; operation: "archive" | "restore" | "purge"; expected: string | null };
        Returns: undefined;
      };
      save_card_order: {
        Args: { kind: "group" | "submitted" | "card"; items: { id: string; pos: number; previous?: number; stamp?: string; gid?: string | null }[] };
        Returns: undefined;
      };
      manage_imported_records: {
        Args: {p_dataset:string; p_actor:string; p_year:number; p_period:string; p_revision:string;
          p_id:string|null; p_patch:Record<string,string|number|null>|null; p_model:AdmissionCutModelRow|null; p_count:number};
        Returns: undefined;
      };
      apply_data_import: {
        Args: { p_dataset: string; p_batch: string; p_actor: string; p_year: number; p_period: string; p_filename: string;
          p_count: number; p_revision: string; p_model: AdmissionCutModelRow | null; p_merge: boolean };
        Returns: number;
      };
      compare_data_import: {
        Args: { p_dataset: string; p_batch: string; p_actor: string; p_year: number; p_period: string };
        Returns: { university: string; added: number; replaced: number; replacing: number; cleared: number }[];
      };
      restore_data_import: {
        Args: { p_dataset: string; p_batch: string };
        Returns: undefined;
      };
      data_import_scopes: {
        Args: { p_dataset: string };
        Returns: { year: number; period: string; row_count: number }[];
      };
      admin_wonseo_overview: {
        Args: Record<string, never>;
        Returns: AdminWonseoOverviewRow[];
      };
      student_counseling_slots: {
        Args: Record<string, never>;
        Returns: StudentCounselingSlot[];
      };
      book_slot: {
        Args: { p_slot_id: string };
        Returns: undefined;
      };
      cancel_slot: {
        Args: { p_slot_id: string };
        Returns: undefined;
      };
      current_student_grade: {
        Args: Record<string, never>;
        Returns: number | null;
      };
      current_student_class_no: {
        Args: Record<string, never>;
        Returns: number | null;
      };
      search_admission_cutoff_candidates: {
        Args: { p_university: string; p_department: string; p_limit?: number };
        Returns: { university: string; department: string; score: number }[];
      };
      jeongsi_universities: {
        Args: Record<string, never>;
        Returns: { university: string }[];
      };
      jeongsi_departments: {
        Args: { p_universities: string[] };
        Returns: { department: string }[];
      };
      autocomplete_cutoff_universities: {
        Args: { p_query: string; p_limit?: number };
        Returns: { university: string }[];
      };
      autocomplete_cutoff_departments: {
        Args: { p_query: string; p_university?: string | null; p_limit?: number };
        Returns: { university: string; department: string }[];
      };
      autocomplete_cutoff_admission_types: {
        Args: {
          p_query: string;
          p_university?: string | null;
          p_department?: string | null;
          p_limit?: number;
        };
        Returns: { admission_type: string; department: string; track: string | null }[];
      };
      autocomplete_competition_universities: {
        Args: { p_query?: string; p_limit?: number };
        Returns: { university: string }[];
      };
      autocomplete_competition_departments: {
        Args: { p_university: string; p_limit?: number };
        Returns: { department: string }[];
      };
      autocomplete_competition_has_summary: {
        Args: { p_university: string };
        Returns: boolean;
      };
      autocomplete_competition_admission_types: {
        Args: { p_university: string; p_department?: string | null };
        Returns: { admission_type: string }[];
      };
      autocomplete_offering_universities: {
        Args: { p_query: string; p_limit?: number };
        Returns: { university: string }[];
      };
      autocomplete_offering_departments: {
        Args: { p_query: string; p_university?: string | null; p_limit?: number };
        Returns: { university: string; department: string }[];
      };
      autocomplete_offering_admission_types: {
        Args: {
          p_query: string;
          p_university?: string | null;
          p_department?: string | null;
          p_track?: string | null;
          p_limit?: number;
        };
        Returns: { admission_type: string; department: string; track: string }[];
      };
    };
  };
};
