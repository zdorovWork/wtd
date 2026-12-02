export type TMovieRow = {
  slug: string;
  title: string;
  description: string;
  year: number;
  genres: string[];
  runtime_minutes: number;
  director: string;
  tags: string[];
};

export type TMovie = {
  category: "movies";
  slug: string;
  title: string;
  description: string;
  year: number;
  genres: string[];
  runtimeMinutes: number;
  director: string;
  tags: string[];
};

export type TMovieQuestionRow = {
  id: string;
  tag_id: string;
  text: string;
};

export type TMovieQuestion = {
  id: string;
  tagId: string;
  text: string;
};
