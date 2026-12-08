package com.trainbooking.station;

import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class StationRepository {

    public record Station(long stationId, String stationCode, String stationName, String city, String state,
                          boolean active) {
    }

    private final JdbcClient jdbc;

    public StationRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Station> findAll() {
        return jdbc.sql("SELECT station_id, station_code, station_name, city, state, active FROM stations ORDER BY station_name")
                .query(Station.class).list();
    }

    public long insert(String code, String name, String city, String state, boolean active) {
        return jdbc.sql("""
                INSERT INTO stations (station_code, station_name, city, state, active)
                VALUES (?, ?, ?, ?, ?) RETURNING station_id
                """).params(code, name, city, state, active).query(Long.class).single();
    }

    public int update(long id, String code, String name, String city, String state, boolean active) {
        return jdbc.sql("""
                UPDATE stations SET station_code = ?, station_name = ?, city = ?, state = ?, active = ?
                WHERE station_id = ?
                """).params(code, name, city, state, active, id).update();
    }

    public boolean isAssigned(long userId, long stationId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM user_station_assignments WHERE user_id = ? AND station_id = ?)")
                .params(userId, stationId).query(Boolean.class).single();
    }
}
