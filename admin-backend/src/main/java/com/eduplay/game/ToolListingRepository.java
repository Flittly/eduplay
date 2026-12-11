package com.eduplay.game;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ToolListingRepository extends JpaRepository<ToolListing, String> {
    List<ToolListing> findByActiveTrueOrderByToolCode();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select item from ToolListing item where item.toolCode = :code")
    Optional<ToolListing> lockByCode(@Param("code") String code);
}
