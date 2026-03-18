// Documentation site type definitions

export type PackageLayer = 'core' | 'infrastructure' | 'application' | 'developer';

export interface PackageDoc {
  name: string;
  fullName: string;
  description: string;
  layer: PackageLayer;
  version: string;
  installCommand: string;
  repoPath: string;
  tags: string[];
  apiSummary: ApiEntry[];
  quickExample: CodeExample;
  detailedExamples?: CodeExample[];
}

export interface ApiEntry {
  kind: 'function' | 'class' | 'interface' | 'type' | 'constant';
  name: string;
  signature: string;
  description: string;
  params?: ApiParam[];
  returns?: string;
  example?: string;
}

export interface ApiParam {
  name: string;
  type: string;
  description: string;
  optional?: boolean;
  default?: string;
}

export interface CodeExample {
  title: string;
  description: string;
  language: string;
  code: string;
}

export interface NavItem {
  label: string;
  href: string;
  children?: NavItem[];
}

export interface TOCEntry {
  id: string;
  text: string;
  level: number;
}

export interface SearchResult {
  type: 'page' | 'package' | 'api' | 'example';
  title: string;
  description: string;
  href: string;
  package?: string;
}

export interface FeatureItem {
  icon: string;
  title: string;
  description: string;
}

export interface ExampleDoc {
  id: string;
  title: string;
  description: string;
  packages: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  code: string;
  language: string;
}
