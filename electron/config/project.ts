// Where Cueline looks for its own releases. Until you set your GitHub username here
// and in package.json ("build.publish"), update checks are skipped, so the app never
// pulls in someone else's builds.
export const UPDATE_REPO_OWNER: string = 'karthiklucky1';
export const UPDATE_REPO_NAME: string = 'Cueline';

export function isUpdateRepoConfigured(): boolean {
    return UPDATE_REPO_OWNER !== 'YOUR_GITHUB_USERNAME';
}
