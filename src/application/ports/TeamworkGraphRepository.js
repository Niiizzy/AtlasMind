/** Application port for current-user Teamwork Graph relationship discovery. */
export class TeamworkGraphRepository {
  async findForIssue(_request) {
    throw new Error('TeamworkGraphRepository.findForIssue must be implemented by an adapter.');
  }
}
