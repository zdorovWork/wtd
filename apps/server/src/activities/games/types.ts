export type TGameRow = {
  slug: string;
  title: string;
  description: string;
  year: number;
  genres: string[];
  platforms: string[];
  play_modes: string[];
  tags: string[];
};

export type TGame = {
  category: "games";
  slug: string;
  title: string;
  description: string;
  year: number;
  genres: string[];
  platforms: string[];
  playModes: string[];
  tags: string[];
};

export type TGameQuestionRow = {
  id: string;
  tag_id: string;
  text: string;
};

export type TGameQuestion = {
  id: string;
  tagId: string;
  text: string;
};
