package com.muamalat.mdirect.repository.user;

import com.muamalat.mdirect.model.user.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepository {
  private final NamedParameterJdbcTemplate jdbc;
  public UserRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

  private UserAccount account(java.sql.ResultSet r,int rowNum) throws java.sql.SQLException {
    return new UserAccount(r.getObject("id",UUID.class),r.getString("username"),r.getString("sales_account"),
        r.getString("full_name"),r.getString("password_hash"),r.getString("avatar_object_key"),r.getBoolean("is_active"));
  }

  public Optional<UserAccount> activeByIdentifier(String identifier) {
    var rows=jdbc.query("SELECT id,username,sales_account,full_name,password_hash,avatar_object_key,is_active FROM v_auth_user_accounts WHERE is_active AND (lower(username)=:key OR lower(sales_account)=:key) ORDER BY id LIMIT 2",Map.of("key",identifier.toLowerCase(Locale.ROOT)),this::account);
    return rows.size()==1?Optional.of(rows.getFirst()):Optional.empty();
  }
  public Optional<UserAccount> active(UUID id) {
    return jdbc.query("SELECT id,username,sales_account,full_name,password_hash,avatar_object_key,is_active FROM v_auth_user_accounts WHERE id=:id AND is_active",Map.of("id",id),this::account).stream().findFirst();
  }
  public Map<UUID,UserAccount> active(Collection<UUID> ids) {
    if(ids.isEmpty())return Map.of(); var out=new LinkedHashMap<UUID,UserAccount>();
    jdbc.query("SELECT id,username,sales_account,full_name,password_hash,avatar_object_key,is_active FROM v_auth_user_accounts WHERE id IN (:ids) AND is_active ORDER BY full_name,id",Map.of("ids",ids),this::account).forEach(u->out.put(u.id(),u)); return out;
  }
  public List<UUID> activeIds() {
    return jdbc.query("SELECT id FROM v_auth_user_accounts WHERE is_active ORDER BY id",Map.of(),(r,n)->r.getObject("id",UUID.class));
  }
  public Optional<UUID> resolveKey(String key) {
    try { UUID id=UUID.fromString(key); if(active(id).isPresent())return Optional.of(id); } catch(IllegalArgumentException ignored) { }
    return activeByIdentifier(key).map(UserAccount::id);
  }
  public Map<UUID,List<String>> roles(Collection<UUID> ids) {
    if(ids.isEmpty())return Map.of(); var out=new HashMap<UUID,List<String>>();
    jdbc.query("SELECT user_id,code FROM v_user_roles WHERE user_id IN (:ids) ORDER BY code",Map.of("ids",ids),(r,n)->{out.computeIfAbsent(r.getObject("user_id",UUID.class),k->new ArrayList<>()).add(r.getString("code"));return null;}); return out;
  }
  public Map<UUID,List<Target>> targets(Collection<UUID> ids) {
    if(ids.isEmpty())return Map.of(); var out=new HashMap<UUID,List<Target>>();
    jdbc.query("SELECT user_id,target_id,name,target_value,description FROM v_user_targets WHERE user_id IN (:ids) ORDER BY name",Map.of("ids",ids),(r,n)->{out.computeIfAbsent(r.getObject("user_id",UUID.class),k->new ArrayList<>()).add(new Target(r.getObject("target_id",UUID.class),r.getString("name"),r.getBigDecimal("target_value"),r.getString("description")));return null;}); return out;
  }
  public Map<UUID,Integer> unread(Collection<UUID> ids) {
    if(ids.isEmpty())return Map.of(); var out=new HashMap<UUID,Integer>();
    jdbc.query("SELECT user_id,unread_count FROM v_user_unread_counts WHERE user_id IN (:ids)",Map.of("ids",ids),(r,n)->{out.put(r.getObject("user_id",UUID.class),r.getInt("unread_count"));return null;}); return out;
  }
  public Map<UUID,Integer> activeLeadCounts(Collection<UUID> ids) {
    if(ids.isEmpty())return Map.of(); var out=new HashMap<UUID,Integer>();
    jdbc.query("SELECT user_id,active_lead_count FROM v_user_active_lead_counts WHERE user_id IN (:ids)",Map.of("ids",ids),(r,n)->{out.put(r.getObject("user_id",UUID.class),r.getInt("active_lead_count"));return null;}); return out;
  }
}
