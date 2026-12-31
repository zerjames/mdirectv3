package com.muamalat.mdirect.repository.organization;

import static com.muamalat.mdirect.repository.JdbcRows.*;

import com.muamalat.mdirect.dto.response.common.WorkScheduleResponse;
import com.muamalat.mdirect.model.organization.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class OrganizationRepository {
  private final NamedParameterJdbcTemplate jdbc;

  public OrganizationRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<UserAssignment> assignments(Collection<UUID> users) {
    if (users.isEmpty()) return List.of();
    return jdbc.query(
        """
SELECT user_id,assignment_id,position_id,is_primary,organization_unit_id,reports_to_position_id,
       position_code,position_name,unit_code,unit_name,region,work_start_time,cutoff_time,timezone,
       supervisor_user_id,supervisor_sales_account,supervisor_name,supervisor_position_name
FROM v_active_user_assignments WHERE user_id IN (:users) ORDER BY is_primary DESC,assignment_id
""",
        Map.of("users", users),
        (r, n) ->
            new UserAssignment(
                uuid(r, "user_id"),
                new Assignment(
                    uuid(r, "assignment_id"),
                    uuid(r, "position_id"),
                    uuid(r, "organization_unit_id"),
                    uuid(r, "reports_to_position_id"),
                    r.getBoolean("is_primary"),
                    r.getString("position_code"),
                    r.getString("position_name"),
                    r.getString("unit_code"),
                    r.getString("unit_name"),
                    r.getString("region"),
                    r.getString("work_start_time"),
                    r.getString("cutoff_time"),
                    r.getString("timezone"),
                    uuid(r, "supervisor_user_id"),
                    r.getString("supervisor_sales_account"),
                    r.getString("supervisor_name"),
                    r.getString("supervisor_position_name"))));
  }

  public Set<UUID> descendants(UUID user) {
    return new HashSet<>(jdbc.query("SELECT DISTINCT a.user_id FROM v_active_user_assignments a JOIN v_org_position_closure c ON c.descendant_position_id=a.position_id JOIN v_active_user_assignments root ON root.user_id=:user AND root.position_id=c.ancestor_position_id WHERE a.user_id<>:user",Map.of("user",user),(r,n)->uuid(r,"user_id")));
  }

  public Set<UUID> scopedUnits(UUID user) {
    return new HashSet<>(jdbc.query("SELECT unit_id FROM v_user_scoped_units WHERE scope_user_id=:user",Map.of("user",user),(r,n)->uuid(r,"unit_id")));
  }

  public boolean containsDescendantPosition(UUID user, UUID position) {
    return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM v_active_user_assignments root JOIN v_org_position_closure c ON c.ancestor_position_id=root.position_id WHERE root.user_id=:user AND c.descendant_position_id=:position)",Map.of("user",user,"position",position),Boolean.class));
  }

  public Set<UUID> primaryUsersInScope(UUID actor, Set<UUID> units) {
    var params=new MapSqlParameterSource("actor",actor).addValue("units",units);
    String filter=units.isEmpty()?"":" AND a.organization_unit_id IN (:units)";
    return new HashSet<>(jdbc.query("SELECT DISTINCT a.user_id FROM v_active_user_assignments a WHERE a.is_primary AND (EXISTS(SELECT 1 FROM v_active_user_assignments root JOIN v_org_position_closure c ON c.ancestor_position_id=root.position_id WHERE root.user_id=:actor AND c.descendant_position_id=a.position_id)"+filter+")",params,(r,n)->uuid(r,"user_id")));
  }

  public Set<UUID> usersInUnits(Set<UUID> units) {
    if (units.isEmpty()) return Set.of();
    return new HashSet<>(jdbc.query("SELECT DISTINCT user_id FROM v_active_user_assignments WHERE organization_unit_id IN (:units)",Map.of("units",units),(r,n)->uuid(r,"user_id")));
  }

  public Set<UUID> supervisors(Collection<UUID> users) {
    if (users.isEmpty()) return Set.of();
    return new HashSet<>(jdbc.query("SELECT DISTINCT user_id FROM v_org_supervisor_users WHERE user_id IN (:users)",Map.of("users",users),(r,n)->uuid(r,"user_id")));
  }

  public Set<UUID> scopedUsers(Collection<UUID> users) {
    if (users.isEmpty()) return Set.of();
    return new HashSet<>(jdbc.query("SELECT DISTINCT scope_user_id FROM v_user_scoped_units WHERE scope_user_id IN (:users)",Map.of("users",users),(r,n)->uuid(r,"scope_user_id")));
  }

  public Map<UUID, List<UplineNode>> uplineChains(Collection<UUID> users) {
    if (users.isEmpty()) return Map.of();
    var result=new HashMap<UUID,List<UplineNode>>();
    jdbc.query("SELECT root_user_id,level,user_id,sales_account,full_name,position_name,unit_name,region FROM v_user_upline_chain WHERE root_user_id IN (:users) ORDER BY root_user_id,level DESC",Map.of("users",users),(r,n)->{
      result.computeIfAbsent(uuid(r,"root_user_id"),k->new ArrayList<>()).add(new UplineNode(r.getInt("level"),uuid(r,"user_id"),r.getString("sales_account"),r.getString("full_name"),r.getString("position_name"),r.getString("unit_name"),r.getString("region"))); return null;
    });
    return result;
  }

  public WorkScheduleResponse defaultWorkSchedule() {
    var rows =
        jdbc.query(
            """
SELECT work_start_time, cutoff_time, timezone
FROM v_active_org_units
WHERE true
ORDER BY CASE WHEN parent_unit_id IS NULL THEN 0 ELSE 1 END, code
LIMIT 1
""",
            Map.of(),
            (r, n) ->
                WorkScheduleResponse.of(
                    r.getString("work_start_time"),
                    r.getString("cutoff_time"),
                    r.getString("timezone")));
    return rows.isEmpty() ? WorkScheduleResponse.of("08:00", "17:00", "Asia/Jakarta") : rows.getFirst();
  }

  public WorkScheduleResponse userWorkSchedule(UUID userId) {
    if (userId == null) return defaultWorkSchedule();
    var list = assignments(Set.of(userId));
    var primary =
        list.stream()
            .map(UserAssignment::assignment)
            .filter(Assignment::primary)
            .findFirst()
            .orElse(list.isEmpty() ? null : list.getFirst().assignment());
    if (primary == null) return defaultWorkSchedule();
    return WorkScheduleResponse.of(primary.workStartTime(), primary.cutoffTime(), primary.timezone());
  }
}
