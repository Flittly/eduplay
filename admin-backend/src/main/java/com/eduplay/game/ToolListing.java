package com.eduplay.game;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "tool_listing")
@Getter
@Setter
public class ToolListing {
    @Id
    @Column(name = "tool_code", length = 64)
    private String toolCode;

    @Column(name = "published_version", nullable = false, length = 32)
    private String publishedVersion;

    @Column(name = "access_mode", nullable = false, length = 16)
    private String accessMode;

    @Column(nullable = false)
    private boolean active;
}
